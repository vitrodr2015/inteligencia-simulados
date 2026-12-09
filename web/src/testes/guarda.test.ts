import { describe, expect, it } from 'vitest';

// Guarda de REGRA (CLAUDE.md, seção 13): varre o código-fonte de web/src. Os termos proibidos são montados em pedaços para que
// este arquivo não os contenha por extenso.
const fontes = import.meta.glob(
  ['/src/**/*.{ts,tsx}', '!/src/api/schema.d.ts', '!/src/testes/guarda.test.ts'],
  {
    query: '?raw',
    import: 'default',
    eager: true,
  },
) as Record<string, string>;

/** O index.html (fora de src/): a guarda confere que a página não tem nada inline (a CSP não usa nonce). */
const indice = import.meta.glob('/index.html', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

/** Defeitos do HTML que a CSP bloquearia: script sem src, estilo inline e atributo de evento. */
function arquivosComInline(html: string): string[] {
  const achados: string[] = [];
  if (/<script\b(?![^>]*\bsrc\s*=)[^>]*>/i.test(html)) achados.push('script inline');
  if (/<style\b/i.test(html)) achados.push('estilo inline');
  if (/<[a-z][^>]*\son[a-z]+\s*=/i.test(html)) achados.push('atributo de evento');
  if (/<[a-z][^>]*\sstyle\s*=/i.test(html)) achados.push('atributo style');
  return achados;
}

/** O caminho da API do resultado: "/resultado" NÃO seguido de letra e NÃO precedido de ponto (nomes como ./resultadoDoEnvio e a pasta ./resultado/ de uma importação não contam). */
const caminhoDoResultado = new RegExp(String.raw`(?<!\.)/resultado(?![A-Za-z0-9_])`);

/** Os tipos do resultado. */
const TIPOS_DO_RESULTADO = ['ResultadoResponse', 'ItemDoResultadoResponse'];

/**
 * A lista FECHADA de onde o gabarito pode existir (D277): a pasta do resultado, os caminhos das telas do front, o esquema gerado e os
 * testes. NÃO é uma exceção solta: qualquer outro arquivo de web/src que tenha o caminho da API do resultado ou os tipos do
 * resultado é apontado.
 */
const PERMITIDOS_DO_RESULTADO: readonly string[] = [
  '/src/resultado/',
  '/src/rotas.ts',
  '/src/api/schema.d.ts',
  '/src/testes/',
];

const estaPermitido = (arquivo: string, permitidos: readonly string[]) =>
  permitidos.some((p) => (p.endsWith('/') ? arquivo.startsWith(p) : arquivo === p));

/** Função PURA: os arquivos com o caminho /resultado ou os tipos do resultado que NÃO estão na lista de permitidos. */
function arquivosComResultadoForaDoPermitido(
  arquivos: Record<string, string>,
  permitidos: readonly string[],
): string[] {
  return Object.entries(arquivos)
    .filter(([arquivo]) => !estaPermitido(arquivo, permitidos))
    .filter(
      ([, texto]) =>
        caminhoDoResultado.test(texto) || TIPOS_DO_RESULTADO.some((termo) => texto.includes(termo)),
    )
    .map(([arquivo]) => arquivo);
}

const PROIBIDOS: Record<string, string> = {
  html: 'dangerously' + 'SetInnerHTML',
  local: 'local' + 'Storage',
  sessao: 'session' + 'Storage',
  sanitizador: 'DOM' + 'Purify',
  cookie: 'document.' + 'cookie',
  // Texto de questão só vira elemento pelo conversor (D250): nenhuma outra via para HTML cru.
  interno: 'inner' + 'HTML',
  externo: 'outer' + 'HTML',
  adjacente: 'insertAdjacent' + 'HTML',
  escrita: 'document.' + 'write',
  analisador: 'DOM' + 'Parser',
  fragmento: 'createContextual' + 'Fragment',
};

describe('guarda das regras do front', () => {
  it('deve varrer arquivos de verdade (a guarda não pode passar por não ver nada)', () => {
    expect(Object.keys(fontes).length).toBeGreaterThan(5);
    expect(Object.keys(fontes)).toContain('/src/App.tsx');
  });

  for (const [regra, termo] of Object.entries(PROIBIDOS)) {
    it(`deve nao existir ${regra} no codigo-fonte de web/src`, () => {
      const achados = Object.entries(fontes)
        .filter(([, texto]) => texto.includes(termo))
        .map(([arquivo]) => arquivo);

      expect(achados).toEqual([]);
    });
  }

  it('deve a guarda do resultado AINDA pegar o caminho /resultado e /tentativas/x/resultado (e nao os nomes parecidos)', () => {
    const deveriaPegar = [
      "api.GET('/api/v1/tentativas/{id}/resultado', {})",
      'fetch(`/api/v1/tentativas/${id}/resultado`)',
      "const caminho = '/resultado';",
      "get('/tentativas/x/resultado')",
      'url = "/tentativas/123/resultado?x=1"',
      '/resultado',
    ];
    const naoDeveriaPegar = [
      "import { resultadoDoEnvio } from './resultadoDoEnvio';",
      "import { resultadoDoFinalizar } from './resultadoDoEnvio'",
      'const resultadoFinal = 1; // ResultadoFinal',
      "'/api/v1/tentativas/{id}/finalizar'",
      "import { Resultado } from './resultado/Resultado';",
      "import { x } from '../resultado/api';",
    ];

    for (const texto of deveriaPegar) expect(caminhoDoResultado.test(texto), texto).toBe(true);
    for (const texto of naoDeveriaPegar) expect(caminhoDoResultado.test(texto), texto).toBe(false);
  });

  it('deve ninguem na tela da prova ler o relogio para decidir o prazo (so o modulo do relogio le Date.now e performance.now)', () => {
    const daTela = Object.entries(fontes).filter(
      ([arquivo]) =>
        arquivo.startsWith('/src/tentativa/') ||
        arquivo.startsWith('/src/questao/') ||
        arquivo.startsWith('/src/paginas/') ||
        arquivo.startsWith('/src/provas/'),
    );
    expect(daTela.length).toBeGreaterThan(10); // a guarda não pode passar por não ver nada
    const leituraDoRelogio = new RegExp(
      String.raw`\bDate\.now\s*\(|\bperformance\.now\s*\(|new\s+Date\s*\(\s*\)`,
    );

    const achados = daTela
      .filter(([, texto]) => leituraDoRelogio.test(texto))
      .map(([arquivo]) => arquivo);

    expect(achados).toEqual([]);
    expect(leituraDoRelogio.test('const agora = Date.now();')).toBe(true);
    expect(leituraDoRelogio.test('performance.now ()')).toBe(true);
    expect(leituraDoRelogio.test('new Date()')).toBe(true);
    expect(leituraDoRelogio.test('Date.parse(tentativa.prazoEm)')).toBe(false);
  });

  it('deve nao existir eval nem new Function no codigo-fonte do app (nada transforma texto em codigo)', () => {
    const avaliacao = new RegExp(String.raw`\beval\s*\(`);
    const construtor = new RegExp(String.raw`new\s+Function\b`);
    const achados = Object.entries(fontes)
      .filter(([, texto]) => avaliacao.test(texto) || construtor.test(texto))
      .map(([arquivo]) => arquivo);

    expect(achados).toEqual([]);
  });

  it('deve nao existir srcdoc (qualquer caixa) no codigo-fonte de web/src', () => {
    const achados = Object.entries(fontes)
      .filter(([, texto]) => texto.toLowerCase().includes('src' + 'doc'))
      .map(([arquivo]) => arquivo);

    expect(achados).toEqual([]);
  });

  it('deve o gabarito existir SO nas pastas permitidas (lista fechada: resultado/, rotas.ts, o esquema gerado e os testes)', () => {
    const achados = arquivosComResultadoForaDoPermitido(fontes, PERMITIDOS_DO_RESULTADO);

    expect(Object.keys(fontes).length).toBeGreaterThan(40); // a guarda varre TODO o web/src e não pode passar por não ver nada
    expect(achados).toEqual([]);
  });

  it('deve a guarda APONTAR um arquivo falso com a chamada ou os tipos do resultado em tentativa/, fila/, questao/ e nas outras pastas', () => {
    const chamada = "api.GET('/api/v1/tentativas/{id}/resultado', {})";
    const tipo = "import type { ResultadoResponse } from '../api/schema';";
    const itens = "type Item = components['schemas']['ItemDoResultadoResponse'];";
    const falsas: Record<string, string> = {
      '/src/tentativa/Falso.ts': chamada,
      '/src/fila/Falso.ts': tipo,
      '/src/questao/Falso.tsx': itens,
      '/src/paginas/Falso.tsx': chamada,
      '/src/provas/Falso.ts': tipo,
      '/src/auth/Falso.ts': itens,
      '/src/textos.ts': chamada,
      '/src/resultadoFalso/Fora.ts': chamada, // nome parecido NÃO é a pasta permitida
      '/src/resultado/Dentro.ts': chamada + tipo + itens, // permitido
      '/src/rotas.ts': 'export const r = (id: string) => `/tentativas/${id}/resultado`;', // permitido
      '/src/testes/algum.test.ts': chamada + tipo, // permitido
      '/src/tentativa/Limpo.ts':
        "import { resultadoDoEnvio } from './resultadoDoEnvio'; // resultadoDaBusca",
    };

    expect(arquivosComResultadoForaDoPermitido(falsas, PERMITIDOS_DO_RESULTADO).sort()).toEqual(
      [
        '/src/auth/Falso.ts',
        '/src/fila/Falso.ts',
        '/src/paginas/Falso.tsx',
        '/src/provas/Falso.ts',
        '/src/questao/Falso.tsx',
        '/src/resultadoFalso/Fora.ts',
        '/src/tentativa/Falso.ts',
        '/src/textos.ts',
      ].sort(),
    );
  });

  it('deve so src/resultado/api.ts chamar a API do resultado (se ninguem chamar, a guarda esta cega)', () => {
    const chamaAApi = new RegExp(String.raw`/api/v1/tentativas/\{id\}/resultado`);
    const achados = Object.entries(fontes)
      .filter(([arquivo]) => !arquivo.startsWith('/src/testes/'))
      .filter(([, texto]) => chamaAApi.test(texto))
      .map(([arquivo]) => arquivo);

    expect(Object.keys(fontes).some((arquivo) => arquivo.startsWith('/src/resultado/'))).toBe(true);
    expect(achados).toEqual(['/src/resultado/api.ts']);
  });

  it('deve src/rotas.ts so montar caminhos do front (sem /api/, fetch, api. nem importacao)', () => {
    const texto = fontes['/src/rotas.ts'] ?? '';
    expect(texto).not.toBe('');
    const sinais = [new RegExp('/api' + '/'), /\bfetch\b/, /\bapi\./, /^\s*import\b/m, /\bGET\b/];
    for (const sinal of sinais) expect(sinal.test(texto), String(sinal)).toBe(false);
  });

  it('deve o resultado nunca depender da fila nem da tela da prova, e nunca ir para o disco (so memoria do React Query)', () => {
    const doResultado = Object.entries(fontes).filter(([arquivo]) =>
      arquivo.startsWith('/src/resultado/'),
    );
    expect(doResultado.length).toBeGreaterThan(4);
    const dependencias = [
      /from\s+['"]\.\.\/fila[/'"]/,
      /from\s+['"]\.\.\/tentativa[/'"]/,
      /from\s+['"]\.\.\/sessao\/armazenamento/,
      /\bindexedDB\b/,
      /from\s+['"]idb['"]/,
      /\bnavigator\.locks\b/,
      /\bcaches\b\s*\./,
      /\btempoGastoMs\b/,
    ];

    for (const [arquivo, texto] of doResultado) {
      for (const dependencia of dependencias) {
        expect(dependencia.test(texto), `${arquivo} ${String(dependencia)}`).toBe(false);
      }
    }
  });

  it('deve nao existir console.* no codigo-fonte do app (nada que receba token ou senha vai ao console)', () => {
    const achados = Object.entries(fontes)
      .filter(([arquivo]) => !arquivo.startsWith('/src/testes/'))
      .filter(([, texto]) => /\bconsole\s*\./.test(texto))
      .map(([arquivo]) => arquivo);

    expect(achados).toEqual([]);
  });

  it('deve ter todo texto de interface no arquivo unico de textos (nenhum componente com texto solto em portugues)', () => {
    const componentes = Object.entries(fontes).filter(
      ([arquivo]) => arquivo.endsWith('.tsx') && !arquivo.includes('/src/main.tsx'),
    );
    const comTextoSolto = componentes
      .filter(([, texto]) =>
        />\s*[A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç]+(\s+[a-záéíóúâêôãõç]+)+[.!?…]?\s*</.test(texto),
      )
      .map(([arquivo]) => arquivo);

    expect(comTextoSolto).toEqual([]);
  });

  it('deve so src/historico/api.ts chamar GET /tentativas (a lista); se ninguem chamar, a guarda esta cega', () => {
    const chamaALista = /\.GET\(\s*['"]\/api\/v1\/tentativas['"]/;
    const achados = Object.entries(fontes)
      .filter(([arquivo]) => !arquivo.startsWith('/src/testes/'))
      .filter(([, texto]) => chamaALista.test(texto))
      .map(([arquivo]) => arquivo);

    expect(Object.keys(fontes).some((arquivo) => arquivo.startsWith('/src/historico/'))).toBe(true);
    expect(achados).toEqual(['/src/historico/api.ts']);
    // a própria expressão: pega a lista, não o POST que inicia nem o GET por id
    expect(chamaALista.test("api.GET('/api/v1/tentativas', {})")).toBe(true);
    expect(chamaALista.test("api.POST('/api/v1/tentativas', {})")).toBe(false);
    expect(chamaALista.test("api.GET('/api/v1/tentativas/{id}', {})")).toBe(false);
  });

  it('deve a guarda APONTAR um arquivo falso em historico/ com a chamada ou os tipos do resultado (historico/ fica FORA da lista de permitidos)', () => {
    const chamada = "api.GET('/api/v1/tentativas/{id}/resultado', {})";
    const tipo = "import type { ResultadoResponse } from '../api/schema';";
    const itens = "type Item = components['schemas']['ItemDoResultadoResponse'];";
    const falsas: Record<string, string> = {
      '/src/historico/Falso.ts': chamada,
      '/src/historico/Falso.tsx': tipo,
      '/src/historico/Outro.ts': itens,
      '/src/historico/Limpo.ts': "export const rotaDoResultado = () => '';",
    };

    expect(PERMITIDOS_DO_RESULTADO).not.toContain('/src/historico/');
    expect(arquivosComResultadoForaDoPermitido(falsas, PERMITIDOS_DO_RESULTADO).sort()).toEqual([
      '/src/historico/Falso.ts',
      '/src/historico/Falso.tsx',
      '/src/historico/Outro.ts',
    ]);
  });

  it('deve o historico nunca depender do resultado, da fila nem da tela da prova, e nunca ir para o disco (so memoria do React Query)', () => {
    const doHistorico = Object.entries(fontes).filter(([arquivo]) =>
      arquivo.startsWith('/src/historico/'),
    );
    expect(doHistorico.length).toBeGreaterThan(4);
    const dependencias = [
      /from\s+['"]\.\.\/resultado[/'"]/,
      /from\s+['"]\.\.\/fila[/'"]/,
      /from\s+['"]\.\.\/tentativa[/'"]/,
      /from\s+['"]\.\.\/sessao\/armazenamento/,
      /\bindexedDB\b/,
      /from\s+['"]idb['"]/,
      /\bnavigator\.locks\b/,
      /\bcaches\b\s*\./,
      /\btempoGastoMs\b/,
    ];

    for (const [arquivo, texto] of doHistorico) {
      for (const dependencia of dependencias) {
        expect(dependencia.test(texto), `${arquivo} ${String(dependencia)}`).toBe(false);
      }
    }
  });

  it('deve nenhum codigo ler ou enviar tempoGastoMs (so comentarios podem citar o nome; testes e o esquema gerado ficam de fora)', () => {
    const semComentarios = (texto: string) =>
      texto.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
    const usa = (texto: string) => semComentarios(texto).includes('tempo' + 'GastoMs');
    const achados = Object.entries(fontes)
      .filter(([arquivo]) => !arquivo.startsWith('/src/testes/'))
      .filter(([, texto]) => usa(texto))
      .map(([arquivo]) => arquivo);

    expect(Object.keys(fontes).length).toBeGreaterThan(40);
    expect(achados).toEqual([]);
    // a própria regra: pega o código, não o comentário
    expect(usa('const corpo = { alternativa, tempoGastoMs: 12 };')).toBe(true);
    expect(usa('const x = resposta.tempoGastoMs;')).toBe(true);
    expect(usa("const nome = 'tempoGastoMs';")).toBe(true);
    expect(usa('// nunca enviar tempoGastoMs')).toBe(false);
    expect(usa('/** NÃO leva `tempoGastoMs` (LGPD) */ const a = 1;')).toBe(false);
    expect(usa('/*\n * tempoGastoMs\n */')).toBe(false);
  });

  it('deve as regras globais (console, eval, innerHTML e textos soltos) varrerem tambem src/historico/ e src/resultado/', () => {
    for (const pasta of ['/src/historico/', '/src/resultado/']) {
      const daPasta = Object.keys(fontes).filter((arquivo) => arquivo.startsWith(pasta));
      expect(daPasta.length, pasta).toBeGreaterThan(3);
    }
    expect(Object.keys(fontes)).toContain('/src/historico/TelaDoHistorico.tsx'); // um .tsx de verdade, que a regra dos textos varre
  });

  // ---- Fatia 7a (D284 e D285): CSP, cabeçalhos e index.html ----

  it('deve o index.html nao ter script inline, estilo inline, atributo de evento nem meta de CSP (a politica so vale por cabecalho)', () => {
    const html = indice['/index.html'] ?? '';
    expect(html).toContain('<div id="raiz">'); // a guarda não pode passar por não ler o arquivo

    expect(arquivosComInline(html)).toEqual([]);
    expect(/<meta[^>]+http-equiv/i.test(html)).toBe(false);
    // a própria regra: pega os defeitos de verdade
    expect(arquivosComInline('<script>x()</script>')).not.toEqual([]);
    expect(arquivosComInline('<script type="module">x()</script>')).not.toEqual([]);
    expect(arquivosComInline('<style>a{}</style>')).not.toEqual([]);
    expect(arquivosComInline('<a onclick="x()">')).not.toEqual([]);
    expect(arquivosComInline('<script type="module" src="/a.js"></script>')).toEqual([]);
  });

  it('deve nada em src/ escrever cabecalho de seguranca a mao (so web/seguranca/ os conhece)', () => {
    const termos = [
      'Content-Security-' + 'Policy',
      'X-Frame-' + 'Options',
      'Strict-Transport-' + 'Security',
      'Permissions-' + 'Policy',
      'Cross-Origin-Opener-' + 'Policy',
      'X-Content-Type-' + 'Options',
    ];
    const achados = Object.entries(fontes)
      .filter(([arquivo]) => !arquivo.startsWith('/src/testes/'))
      .filter(([, texto]) => termos.some((termo) => texto.includes(termo)))
      .map(([arquivo]) => arquivo);

    expect(achados).toEqual([]);
  });

  it('deve a politica CSP existir num lugar so: a funcao de web/seguranca/politicaCsp.ts', () => {
    const doNode = import.meta.glob(
      ['/seguranca/**/*.ts', '/pwa/**/*.ts', '/scripts/**/*.mjs', '/vite.config.ts'],
      { query: '?raw', import: 'default', eager: true },
    ) as Record<string, string>;
    const semTestes = Object.fromEntries(
      Object.entries(fontes).filter(([arquivo]) => !arquivo.startsWith('/src/testes/')),
    );
    const todos = { ...semTestes, ...doNode };
    const achados = Object.entries(todos)
      .filter(([, texto]) => texto.includes('default-' + 'src'))
      .map(([arquivo]) => arquivo);

    expect(Object.keys(doNode)).toContain('/seguranca/politicaCsp.ts');
    expect(Object.keys(doNode)).toContain('/pwa/conferirDist.ts');
    expect(achados).toEqual(['/seguranca/politicaCsp.ts']);
  });

  it('deve nenhum codigo de web/seguranca/ e web/pwa/ chamar a API, ler resultado, historico, fila nem tempoGastoMs', () => {
    const doNode = import.meta.glob(['/seguranca/**/*.ts', '/pwa/**/*.ts'], {
      query: '?raw',
      import: 'default',
      eager: true,
    }) as Record<string, string>;
    const proibidos = [
      /\/api\/v1/,
      /\bfetch\s*\(/,
      /\bindexedDB\b/,
      /from\s+['"].*\/src\//,
      /\btempoGastoMs\b/,
    ];

    expect(Object.keys(doNode).length).toBeGreaterThan(5);
    for (const [arquivo, texto] of Object.entries(doNode)) {
      for (const proibido of proibidos) {
        // a conferência do dist CITA tempoGastoMs partido em pedaços; o termo inteiro nunca aparece por extenso
        expect(proibido.test(texto), `${arquivo} ${String(proibido)}`).toBe(false);
      }
    }
  });

  // ---- Fatia 7b (D286 a D288): service worker, cache e registro ----

  /** Os arquivos FORA da pasta `pasta` (e fora dos testes) que têm algum dos termos. Função pura, testada com amostras. */
  const arquivosComTermoForaDe = (
    arquivos: Record<string, string>,
    pasta: string,
    termos: readonly RegExp[],
  ): string[] =>
    Object.entries(arquivos)
      .filter(([arquivo]) => !arquivo.startsWith(pasta) && !arquivo.startsWith('/src/testes/'))
      .filter(([, texto]) => termos.some((termo) => termo.test(texto)))
      .map(([arquivo]) => arquivo);

  const REGISTRO_DO_SW = [/workbox-window/, /\bserviceWorker\b/, /\bnew Workbox\b/];
  const CACHE_DO_NAVEGADOR = [/\bcaches\s*\./, /\bCacheStorage\b/, /\bnew Cache\b/];

  it('deve workbox-window e o registro do service worker existir SO em src/pwa/ (e la ele existe)', () => {
    expect(fontes['/src/pwa/instancia.ts']).toContain('workbox-window');
    expect(arquivosComTermoForaDe(fontes, '/src/pwa/', REGISTRO_DO_SW)).toEqual([]);
  });

  it('deve nenhuma pasta fora de src/pwa/ usar caches.* nem a Cache API', () => {
    expect(arquivosComTermoForaDe(fontes, '/src/pwa/', CACHE_DO_NAVEGADOR)).toEqual([]);
  });

  it('deve a guarda APONTAR um arquivo falso fora de src/pwa/ que registra o worker ou abre um cache (e deixar o de src/pwa/)', () => {
    const falsos: Record<string, string> = {
      '/src/tentativa/Falso.ts': "navigator.serviceWorker.register('/sw.js');",
      '/src/historico/Falso.ts': "import { Workbox } from 'workbox-window';",
      '/src/resultado/Falso.ts': "const c = await caches.open('dados');",
      '/src/fila/Falso.ts': 'const s: CacheStorage = self.caches;',
      '/src/pwa/Dentro.ts':
        "navigator.serviceWorker.register('/sw.js'); caches.open('x'); // permitido aqui",
      '/src/testes/algum.test.ts': "caches.open('x')", // testes ficam de fora
      '/src/tentativa/Limpo.ts': 'const cachesDeImagem = 1; // só o nome parecido: não é o objeto',
    };

    expect(arquivosComTermoForaDe(falsos, '/src/pwa/', REGISTRO_DO_SW)).toEqual([
      '/src/tentativa/Falso.ts',
      '/src/historico/Falso.ts',
    ]);
    expect(arquivosComTermoForaDe(falsos, '/src/pwa/', CACHE_DO_NAVEGADOR)).toEqual([
      '/src/resultado/Falso.ts',
      '/src/fila/Falso.ts',
    ]);
  });

  it('deve o registro e o aviso (src/pwa/) nunca citarem /api, nem lerem resultado, historico, fila ou tempoGastoMs', () => {
    const daPasta = Object.entries(fontes).filter(([arquivo]) => arquivo.startsWith('/src/pwa/'));
    expect(daPasta.length).toBeGreaterThan(5);
    const proibidos = [
      /\/api\b/,
      /from\s+['"]\.\.\/(resultado|historico|fila)[/'"]/,
      /\bindexedDB\b/,
      /\blocalStorage\b/,
      /\btempoGastoMs\b/,
    ];

    for (const [arquivo, texto] of daPasta) {
      for (const proibido of proibidos) {
        expect(proibido.test(texto), `${arquivo} ${String(proibido)}`).toBe(false);
      }
    }
  });

  it('deve a configuracao do service worker citar /api SO na lista de negados da navegacao', () => {
    const doNode = import.meta.glob('/pwa/configuracaoDoSw.ts', {
      query: '?raw',
      import: 'default',
      eager: true,
    }) as Record<string, string>;
    const texto = (doNode['/pwa/configuracaoDoSw.ts'] ?? '')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

    expect(texto).toContain('NEGADOS_NO_FALLBACK');
    expect(texto.match(/api/g)).toHaveLength(1); // a única menção (fora de comentários) é o padrão que nega /api
    expect(texto).not.toMatch(/runtimeCaching|skipWaiting:\s*true|clientsClaim:\s*true/);
  });

  // ---- Fatia 8a (D289): ambiente de teste local, segredos e documentos ----

  const doAmbiente = () =>
    import.meta.glob(['/ferramentas/*.ts', '/scripts/ver-o-app.ts'], {
      query: '?raw',
      import: 'default',
      eager: true,
    }) as Record<string, string>;

  it('deve nenhum arquivo versionado de texto conter segredo, senha gerada, chave privada ou valor literal de variavel secreta', () => {
    const doNode = import.meta.glob(
      [
        '/ferramentas/*.ts',
        '/scripts/*.{ts,mjs}',
        '/e2e/*.ts',
        '/*.md',
        '/docs/*.md',
        '/seguranca/*.ts',
        '/pwa/*.ts',
        '/vite.config.ts',
        '/index.html',
      ],
      { query: '?raw', import: 'default', eager: true },
    ) as Record<string, string>;
    const semTestes = Object.fromEntries(
      Object.entries(fontes).filter(([arquivo]) => !arquivo.startsWith('/src/testes/')),
    );
    const todos = { ...semTestes, ...doNode };
    const sinais: [string, RegExp][] = [
      ['senha gerada (Aa1-...)', /Aa1-[0-9a-f]{8,}/],
      ['chave privada', /-----BEGIN/],
      [
        'valor literal de variavel secreta',
        /(JWT_SECRET|DB_PASSWORD|ADMIN_SENHA|MYSQL_ROOT_PASSWORD|MYSQL_PWD)\s*(:\s*['"`][A-Za-z0-9+/_-]{12,}['"`]|=\s*(?=[A-Za-z+/_-]*\d)[A-Za-z0-9+/_-]{16,})/,
      ],
      ['sequencia hexadecimal longa (parece segredo)', /\b[0-9a-f]{32,}\b/],
    ];

    expect(Object.keys(todos).length).toBeGreaterThan(60); // a guarda não pode passar por não ver nada
    for (const [arquivo, texto] of Object.entries(todos)) {
      for (const [nome, sinal] of sinais)
        expect(sinal.test(texto), `${arquivo}: ${nome}`).toBe(false);
    }
    // a própria regra: pega o que deve pegar
    expect(sinais[0]?.[1].test('Aa1-0123456789abcdef')).toBe(true);
    expect(sinais[2]?.[1].test('JWT_SECRET=abcdef0123456789')).toBe(true);
    expect(sinais[2]?.[1].test("JWT_SECRET: 'abcdefghijklmnop'")).toBe(true);
    expect(sinais[2]?.[1].test('JWT_SECRET: segredos.segredoJwt')).toBe(false);
  });

  it('deve o ambiente de teste (ferramentas/ e o script) nao importar o app, nao chamar /resultado nem usar console', () => {
    const arquivos = doAmbiente();

    expect(Object.keys(arquivos)).toEqual(
      expect.arrayContaining([
        '/ferramentas/orquestrador.ts',
        '/ferramentas/segredos.ts',
        '/ferramentas/real.ts',
        '/scripts/ver-o-app.ts',
      ]),
    );
    for (const [arquivo, texto] of Object.entries(arquivos)) {
      expect(/from\s+['"]\.\.\/src\//.test(texto), `${arquivo} importa src/`).toBe(false);
      expect(caminhoDoResultado.test(texto), `${arquivo} cita /resultado`).toBe(false);
      expect(/\bconsole\s*\./.test(texto), `${arquivo} usa console`).toBe(false);
      expect(/\btempoGastoMs\b/.test(texto), `${arquivo} cita tempoGastoMs`).toBe(false);
    }
  });

  it('deve so o estado ser gravado em arquivo pelo ambiente de teste, e os segredos so irem por variavel de ambiente (nunca na linha de comando)', () => {
    const arquivos = doAmbiente();
    const gravacoes = Object.entries(arquivos).flatMap(([arquivo, texto]) =>
      [
        ...texto.matchAll(
          /\b(writeFileSync|appendFileSync|createWriteStream|writeFile)\s*\(([^\n]*)/g,
        ),
      ].map((m) => `${arquivo}: ${m[2]}`),
    );

    expect(gravacoes).toHaveLength(1);
    expect(gravacoes[0]).toMatch(/real\.ts: arquivoDeEstado, JSON\.stringify\(estado/);
    for (const [arquivo, texto] of Object.entries(arquivos)) {
      // um segredo junto de "NOME=" numa string seria um segredo na linha de comando
      expect(
        /(PASSWORD|SECRET|SENHA|PWD)=(\$\{|['"`][^'"`]+['"`])/.test(texto),
        `${arquivo}: segredo em argumento`,
      ).toBe(false);
    }
  });

  it('deve o guia e o roteiro existirem, com os temas obrigatorios e a secao do que NAO esta pronto para alunos reais', () => {
    const docs = import.meta.glob(['/COMO-VER-O-APP.md', '/docs/roteiro-fatia8.md'], {
      query: '?raw',
      import: 'default',
      eager: true,
    }) as Record<string, string>;
    const guia = docs['/COMO-VER-O-APP.md'] ?? '';
    const roteiro = docs['/docs/roteiro-fatia8.md'] ?? '';

    expect(guia).toContain('npm run ver-o-app:parar');
    expect(guia).toContain('adb reverse');
    expect(guia).not.toMatch(/Aa1-[0-9a-f]{8,}/);
    expect((roteiro.match(/^### \d+\./gm) ?? []).length).toBeGreaterThanOrEqual(30);
    for (const tema of [
      'Cadastro',
      'Logout',
      'Sem conexão no meio da prova',
      'Duas abas na mesma prova',
      'Botão Voltar depois do logout',
      'Service worker registrado',
      'Instalar o app',
      'Atualização com duas abas',
      'Console sem violação',
      'Só com o teclado',
      '360 px',
      'Zoom de 200%',
      'Leitor de tela',
      'adb reverse',
      'iPhone',
      '--tentativas=45',
    ]) {
      expect(roteiro, tema).toContain(tema);
    }
    expect(roteiro).toContain('O que NÃO está pronto para alunos reais');
    for (const pendencia of ['Texto alternativo', 'LGPD', 'HTTPS', 'ícones'])
      expect(roteiro, pendencia).toContain(pendencia);
  });
});
