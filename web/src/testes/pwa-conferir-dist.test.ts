import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { conferirDist } from '../../pwa/conferirDist';
import { gerarArquivoHeaders, gerarTrechoNginx } from '../../seguranca/cabecalhos';

// A conferência do dist/ (D285) contra `dist` FALSOS em pasta temporária: um limpo e um com cada defeito. Dados FICTÍCIOS.

const CONFIG = { imagens: [], api: null };
const publico = (nome: string) => resolve(process.cwd(), 'public', nome);
const raiz = mkdtempSync(join(tmpdir(), 'dist-falso-'));
afterAll(() => rmSync(raiz, { recursive: true, force: true }));

const HTML_LIMPO = `<!doctype html>
<html lang="pt-BR"><head><meta charset="UTF-8" />
<link rel="manifest" href="/manifest.webmanifest" />
<script type="module" crossorigin src="/assets/app-abc.js"></script>
<link rel="stylesheet" crossorigin href="/assets/app-abc.css">
</head><body><div id="raiz"></div></body></html>`;

let contador = 0;
/** Monta um dist limpo e deixa o teste estragar UMA coisa. */
function montar(estragar: (dir: string) => void = () => undefined): string {
  const dir = join(raiz, `dist-${++contador}`);
  mkdirSync(join(dir, 'assets'), { recursive: true });
  writeFileSync(join(dir, 'index.html'), HTML_LIMPO);
  writeFileSync(join(dir, 'assets', 'app-abc.js'), 'console.log("app");');
  writeFileSync(join(dir, 'assets', 'app-abc.css'), 'body{margin:0}');
  for (const nome of [
    'manifest.webmanifest',
    'icone-192.png',
    'icone-512.png',
    'icone-512-maskable.png',
  ]) {
    cpSync(publico(nome), join(dir, nome));
  }
  writeFileSync(join(dir, '_headers'), gerarArquivoHeaders(CONFIG));
  writeFileSync(join(dir, 'cabecalhos.nginx.conf'), gerarTrechoNginx(CONFIG));
  estragar(dir);
  return dir;
}
const trocarNoIndice = (dir: string, de: string | RegExp, para: string) =>
  writeFileSync(
    join(dir, 'index.html'),
    readFileSync(join(dir, 'index.html'), 'utf8').replace(de, para),
  );

describe('conferirDist', () => {
  it('deve nao achar problema num dist limpo', () => {
    expect(conferirDist(montar(), CONFIG)).toEqual([]);
  });

  it('deve apontar o script inline no index.html', () => {
    const dir = montar((d) => trocarNoIndice(d, '</head>', '<script>window.x = 1</script></head>'));

    expect(conferirDist(dir, CONFIG).join('\n')).toMatch(/<script> inline/);
  });

  it('deve apontar estilo inline, atributo style e atributo de evento no index.html', () => {
    const estilo = montar((d) => trocarNoIndice(d, '</head>', '<style>a{}</style></head>'));
    const atributo = montar((d) =>
      trocarNoIndice(d, '<div id="raiz">', '<div id="raiz" style="color:red">'),
    );
    const evento = montar((d) =>
      trocarNoIndice(d, '<div id="raiz">', '<div id="raiz" onclick="x()">'),
    );

    expect(conferirDist(estilo, CONFIG).join('\n')).toMatch(/<style> inline/);
    expect(conferirDist(atributo, CONFIG).join('\n')).toMatch(/atributo style inline/);
    expect(conferirDist(evento, CONFIG).join('\n')).toMatch(/atributo de evento inline/);
  });

  it('deve apontar script e link de outra origem', () => {
    const externo = montar((d) =>
      trocarNoIndice(d, 'src="/assets/app-abc.js"', 'src="https://cdn.exemplo.invalid/x.js"'),
    );
    const relativoAoProtocolo = montar((d) =>
      trocarNoIndice(d, 'href="/assets/app-abc.css"', 'href="//cdn.exemplo.invalid/x.css"'),
    );

    expect(conferirDist(externo, CONFIG).join('\n')).toMatch(/<script src> de outra origem/);
    expect(conferirDist(relativoAoProtocolo, CONFIG).join('\n')).toMatch(/<link> de outra origem/);
  });

  it('deve apontar o manifesto quebrado (JSON invalido) e o manifesto sem campo exigido', () => {
    const quebrado = montar((d) => writeFileSync(join(d, 'manifest.webmanifest'), '{ nao e json'));
    const semCampo = montar((d) => {
      const m = JSON.parse(readFileSync(join(d, 'manifest.webmanifest'), 'utf8')) as Record<
        string,
        unknown
      >;
      delete m.start_url;
      m.display = 'browser';
      writeFileSync(join(d, 'manifest.webmanifest'), JSON.stringify(m));
    });

    expect(conferirDist(quebrado, CONFIG).join('\n')).toMatch(/não é JSON válido/);
    expect(conferirDist(semCampo, CONFIG).join('\n')).toMatch(/campo "start_url"/);
    expect(conferirDist(semCampo, CONFIG).join('\n')).toMatch(/display "standalone"/);
  });

  it('deve apontar o manifesto sem o icone maskable e o icone que falta no dist', () => {
    const semMaskable = montar((d) => {
      const m = JSON.parse(readFileSync(join(d, 'manifest.webmanifest'), 'utf8')) as {
        icons: { purpose: string }[];
      };
      m.icons = m.icons.filter((i) => i.purpose !== 'maskable');
      writeFileSync(join(d, 'manifest.webmanifest'), JSON.stringify(m));
    });
    const faltando = montar((d) => rmSync(join(d, 'icone-512.png')));

    expect(conferirDist(semMaskable, CONFIG).join('\n')).toMatch(/ícone 512x512:maskable/);
    expect(conferirDist(faltando, CONFIG).join('\n')).toMatch(
      /icone-512\.png do manifesto não existe/,
    );
  });

  it('deve apontar o icone com tamanho diferente do declarado e o arquivo que nao e PNG', () => {
    const tamanhoErrado = montar((d) => cpSync(publico('icone-192.png'), join(d, 'icone-512.png')));
    const naoEPng = montar((d) => writeFileSync(join(d, 'icone-192.png'), 'nao e png'));

    expect(conferirDist(tamanhoErrado, CONFIG).join('\n')).toMatch(
      /tem 192x192, mas o manifesto declara 512x512/,
    );
    expect(conferirDist(naoEPng, CONFIG).join('\n')).toMatch(/não é um PNG válido/);
  });

  it('deve apontar o _headers desatualizado e o que falta', () => {
    const velho = montar((d) =>
      writeFileSync(
        join(d, '_headers'),
        gerarArquivoHeaders(CONFIG).replace(
          "script-src 'self'",
          "script-src 'self' 'unsafe-inline'",
        ),
      ),
    );
    const faltando = montar((d) => rmSync(join(d, 'cabecalhos.nginx.conf')));

    expect(conferirDist(velho, CONFIG).join('\n')).toMatch(/_headers está diferente/);
    expect(conferirDist(faltando, CONFIG).join('\n')).toMatch(/não tem cabecalhos\.nginx\.conf/);
  });

  it('deve apontar segredo, tempoGastoMs e dado de teste em qualquer arquivo de texto', () => {
    const marcas = [
      'tempo' + 'GastoMs',
      'JWT_' + 'SECRET',
      '-----BEGIN PRIVATE',
      'aluno@exemplo.' + 'invalid',
    ];
    for (const marca of marcas) {
      const dir = montar((d) =>
        writeFileSync(join(d, 'assets', 'app-abc.js'), `var x = "${marca}";`),
      );

      expect(conferirDist(dir, CONFIG).join('\n'), marca).toMatch(/contém/);
    }
  });

  it('deve apontar /resultado, /historico e localhost fora do JS do app, mas deixar o JS do app falar dessas rotas', () => {
    const rotaNoCss = montar((d) =>
      writeFileSync(join(d, 'assets', 'app-abc.css'), 'a{background:url(/resultado)}'),
    );
    const hostNoHtml = montar((d) =>
      trocarNoIndice(d, '</head>', '<!-- http://localhost:8080 --></head>'),
    );
    const rotaNoJs = montar((d) =>
      writeFileSync(
        join(d, 'assets', 'app-abc.js'),
        'var a="/tentativas/1/resultado",b="/historico";new URL("http://localhost");',
      ),
    );

    expect(conferirDist(rotaNoCss, CONFIG).join('\n')).toMatch(/cita "\/resultado"/);
    expect(conferirDist(hostNoHtml, CONFIG).join('\n')).toMatch(/cita "localhost"/);
    expect(conferirDist(rotaNoJs, CONFIG)).toEqual([]);
  });

  it('deve apontar JS ou CSS acima do limite de tamanho', () => {
    const dir = montar();

    expect(conferirDist(dir, CONFIG, { js: 5 }).join('\n')).toMatch(/maior JS tem \d+ bytes/);
    expect(conferirDist(dir, CONFIG, { css: 5 }).join('\n')).toMatch(/maior CSS tem \d+ bytes/);
  });

  it('deve pedir o build quando nao existe index.html', () => {
    expect(conferirDist(join(raiz, 'nao-existe'), CONFIG)[0]).toMatch(/rode o build antes/);
  });
});
