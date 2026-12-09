import { describe, expect, it } from 'vitest';
import {
  ErroDeConfiguracaoDeSeguranca,
  lerConfiguracaoDeSeguranca,
  lerOrigemDaApi,
  lerOrigensDeImagem,
} from '../../seguranca/origens';
import { montarPoliticaCsp } from '../../seguranca/politicaCsp';

// A política CSP (D284) e a validação das origens, só por função pura e por string (sem navegador). Dados FICTÍCIOS.

const VAZIA = { imagens: [], api: null };
const diretivas = (politica: string) =>
  new Map(
    politica.split('; ').map((parte) => {
      const [nome, ...valores] = parte.split(' ');
      return [nome as string, valores.join(' ')] as const;
    }),
  );

describe('montarPoliticaCsp', () => {
  it('deve montar cada diretiva com o valor esperado quando nao ha origens', () => {
    const d = diretivas(montarPoliticaCsp(VAZIA));

    expect(Object.fromEntries(d)).toEqual({
      'default-src': "'self'",
      'script-src': "'self'",
      'style-src': "'self'",
      'img-src': "'self'",
      'connect-src': "'self'",
      'font-src': "'self'",
      'object-src': "'none'",
      'base-uri': "'none'",
      'form-action': "'self'",
      'frame-ancestors': "'none'",
      'manifest-src': "'self'",
      'worker-src': "'self'",
    });
  });

  it('deve por as origens de imagem so em img-src e a da API so em connect-src', () => {
    const politica = montarPoliticaCsp({
      imagens: ['https://img.exemplo.invalid', 'https://cdn.exemplo.invalid:8443'],
      api: 'https://api.exemplo.invalid',
    });
    const d = diretivas(politica);

    expect(d.get('img-src')).toBe(
      "'self' https://img.exemplo.invalid https://cdn.exemplo.invalid:8443",
    );
    expect(d.get('connect-src')).toBe("'self' https://api.exemplo.invalid");
    expect(d.get('script-src')).toBe("'self'");
    expect(politica.match(/api\.exemplo\.invalid/g)).toHaveLength(1);
  });

  it('deve NUNCA ter unsafe-inline, unsafe-eval, curinga, data: nem blob: na string final, com ou sem origens', () => {
    const politicas = [
      montarPoliticaCsp(VAZIA),
      montarPoliticaCsp({
        imagens: ['https://a.exemplo.invalid'],
        api: 'https://b.exemplo.invalid',
      }),
      montarPoliticaCsp({ imagens: [], api: 'http://localhost:8080' }),
    ];

    for (const politica of politicas) {
      expect(politica).not.toContain('unsafe-inline');
      expect(politica).not.toContain('unsafe-eval');
      expect(politica).not.toContain('*');
      expect(politica).not.toContain('data:');
      expect(politica).not.toContain('blob:');
      expect(politica).not.toMatch(/(^|[\s;])https?:([\s;]|$)/); // nenhum esquema solto (https: amplo)
      expect(politica).not.toContain('nonce-');
      expect(diretivas(politica).get('frame-ancestors')).toBe("'none'");
      expect(diretivas(politica).get('object-src')).toBe("'none'");
    }
  });

  it('deve ser deterministica (a mesma entrada da a mesma string)', () => {
    const entrada = { imagens: ['https://a.exemplo.invalid'], api: null };

    expect(montarPoliticaCsp(entrada)).toBe(montarPoliticaCsp({ ...entrada }));
  });
});

describe('lerOrigensDeImagem', () => {
  it('deve dar lista vazia quando a variavel esta vazia, em branco ou ausente (so o self)', () => {
    expect(lerOrigensDeImagem(undefined)).toEqual([]);
    expect(lerOrigensDeImagem('')).toEqual([]);
    expect(lerOrigensDeImagem('   ')).toEqual([]);
  });

  it('deve aceitar host, host:porta e https://host, normalizar para https em minusculas e tirar a porta 443', () => {
    expect(
      lerOrigensDeImagem('Img.Exemplo.Invalid, https://cdn.exemplo.invalid:8443 ,localhost:3000'),
    ).toEqual([
      'https://img.exemplo.invalid',
      'https://cdn.exemplo.invalid:8443',
      'https://localhost:3000',
    ]);
    expect(lerOrigensDeImagem('a.exemplo.invalid:443')).toEqual(['https://a.exemplo.invalid']);
  });

  it('deve normalizar hosts duplicados (maiuscula, com e sem https://, porta padrao) para um so', () => {
    expect(
      lerOrigensDeImagem(
        'a.exemplo.invalid,A.EXEMPLO.INVALID,https://a.exemplo.invalid,a.exemplo.invalid:443',
      ),
    ).toEqual(['https://a.exemplo.invalid']);
  });

  it.each([
    ['http://img.exemplo.invalid', 'https'],
    ['ftp://img.exemplo.invalid', 'https'],
    ['*', 'curinga'],
    ['*.exemplo.invalid', 'curinga'],
    ['https://*.exemplo.invalid', 'curinga'],
    ['img.exemplo.invalid/pasta', 'caminho'],
    ['https://img.exemplo.invalid/', 'caminho'],
    ['https://img.exemplo.invalid/a?b=1', 'caminho'],
    ['usuario@img.exemplo.invalid', 'usuário'],
    ['img exemplo.invalid', 'espaço'],
    ['a.exemplo.invalid,,b.exemplo.invalid', 'vazio'],
    ['a.exemplo.invalid,', 'vazio'],
    ['img.exemplo.invalid:0', 'host válido'],
    ['img.exemplo.invalid:99999', 'host válido'],
    ['img.exemplo.invalid:abc', 'host válido'],
    ['-ruim.exemplo.invalid', 'host válido'],
    ['[::1]', 'host válido'],
    ['https://', 'host válido'],
    ['exemplo_invalido.com', 'host válido'],
  ])('deve rejeitar %j com mensagem clara (%s)', (entrada, trecho) => {
    expect(() => lerOrigensDeImagem(entrada)).toThrow(ErroDeConfiguracaoDeSeguranca);
    expect(() => lerOrigensDeImagem(entrada)).toThrow(/VITE_IMAGENS_ORIGENS/);
    expect(() => lerOrigensDeImagem(entrada)).toThrow(new RegExp(trecho));
  });
});

describe('lerOrigemDaApi', () => {
  it('deve dar null quando vazia (a API na mesma origem: so o self)', () => {
    expect(lerOrigemDaApi(undefined)).toBeNull();
    expect(lerOrigemDaApi('')).toBeNull();
    expect(lerOrigemDaApi('  ')).toBeNull();
  });

  it('deve aceitar https://host[:porta] e http so para localhost e 127.0.0.1, normalizando', () => {
    expect(lerOrigemDaApi('https://API.Exemplo.Invalid')).toBe('https://api.exemplo.invalid');
    expect(lerOrigemDaApi('https://api.exemplo.invalid:8443')).toBe(
      'https://api.exemplo.invalid:8443',
    );
    expect(lerOrigemDaApi('https://api.exemplo.invalid:443')).toBe('https://api.exemplo.invalid');
    expect(lerOrigemDaApi('http://localhost:8080')).toBe('http://localhost:8080');
    expect(lerOrigemDaApi('http://127.0.0.1:8099')).toBe('http://127.0.0.1:8099');
  });

  it.each([
    ['http://api.exemplo.invalid', 'http só'],
    ['api.exemplo.invalid', 'origem'],
    ['https://api.exemplo.invalid/', 'origem'],
    ['https://api.exemplo.invalid/api', 'origem'],
    ['https://api.exemplo.invalid?x=1', 'origem'],
    ['https://usuario@api.exemplo.invalid', 'origem'],
    ['https://*.exemplo.invalid', 'curinga'],
    ['*', 'curinga'],
    ['https://api exemplo.invalid', 'espaço'],
    ['https://api.exemplo.invalid:0', 'host válido'],
    ['https://[::1]', 'origem|host válido'],
  ])('deve rejeitar %j com mensagem clara (%s)', (entrada, trecho) => {
    expect(() => lerOrigemDaApi(entrada)).toThrow(ErroDeConfiguracaoDeSeguranca);
    expect(() => lerOrigemDaApi(entrada)).toThrow(/VITE_API_BASE_URL/);
    expect(() => lerOrigemDaApi(entrada)).toThrow(new RegExp(trecho));
  });
});

describe('lerConfiguracaoDeSeguranca', () => {
  it('deve ler as duas variaveis do ambiente e a configuracao padrao quando nao ha nenhuma', () => {
    expect(lerConfiguracaoDeSeguranca({})).toEqual({ imagens: [], api: null });
    expect(
      lerConfiguracaoDeSeguranca({
        VITE_IMAGENS_ORIGENS: 'img.exemplo.invalid',
        VITE_API_BASE_URL: 'https://api.exemplo.invalid',
      }),
    ).toEqual({ imagens: ['https://img.exemplo.invalid'], api: 'https://api.exemplo.invalid' });
  });

  it('deve falhar (o build falha) quando qualquer uma das duas e invalida', () => {
    expect(() =>
      lerConfiguracaoDeSeguranca({ VITE_IMAGENS_ORIGENS: 'http://x.exemplo.invalid' }),
    ).toThrow(ErroDeConfiguracaoDeSeguranca);
    expect(() =>
      lerConfiguracaoDeSeguranca({ VITE_API_BASE_URL: 'http://api.exemplo.invalid' }),
    ).toThrow(ErroDeConfiguracaoDeSeguranca);
  });
});
