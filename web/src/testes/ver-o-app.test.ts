import { describe, expect, it } from 'vitest';
import { montarAmbienteDaApi, montarAmbienteDoFront } from '../../ferramentas/ambiente';
import { ErroDeUso, lerOpcoes, MAXIMO_DE_TENTATIVAS } from '../../ferramentas/opcoes';
import { aleatorio, gerarSegredos, mascarar, segredosQueNaoSaem } from '../../ferramentas/segredos';

// O ambiente de teste local (D289): segredos, opções e ambiente dos processos. Dados FICTÍCIOS.

describe('segredos', () => {
  it('deve gerar valores aleatorios em hexadecimal com os comprimentos combinados', () => {
    const s = gerarSegredos();

    expect(s.senhaDoBanco).toMatch(/^[0-9a-f]{32}$/);
    expect(s.segredoJwt).toMatch(/^[0-9a-f]{64}$/);
    expect(s.adminEmail).toMatch(/^admin\.[0-9a-f]{8}@exemplo\.invalid$/);
    expect(s.adminSenha).toMatch(/^Aa1-[0-9a-f]{24}$/);
    expect(s.alunoEmail).toMatch(/^aluno\.[0-9a-f]{8}@exemplo\.invalid$/);
    expect(s.alunoSenha).toMatch(/^Aa1-[0-9a-f]{16}$/);
  });

  it('deve a senha do admin passar na regra do backend (12 a 72 bytes, sem espaco, sem quebra de linha, sem marcador de exemplo)', () => {
    const { adminSenha } = gerarSegredos();

    expect(Buffer.byteLength(adminSenha)).toBeGreaterThanOrEqual(12);
    expect(Buffer.byteLength(adminSenha)).toBeLessThanOrEqual(72);
    expect(adminSenha).not.toMatch(/\s/);
    expect(adminSenha.toLowerCase().startsWith('troque-')).toBe(false);
    expect(adminSenha).not.toMatch(/<.*>/);
  });

  it('deve ser aleatorio: duas geracoes seguidas nao repetem nenhum valor e os valores de uma geracao sao todos diferentes', () => {
    const a = Object.values(gerarSegredos());
    const b = Object.values(gerarSegredos());

    expect(new Set(a).size).toBe(a.length);
    for (const valor of a) expect(b).not.toContain(valor);
    expect(aleatorio(16)).not.toBe(aleatorio(16));
  });

  it('deve usar o gerador injetado (o teste controla o que sai)', () => {
    let n = 0;
    const s = gerarSegredos((bytes) => String(++n).padStart(bytes * 2, '0'));

    expect(s.senhaDoBanco).toBe('00000000000000000000000000000001');
  });

  it('deve os segredos que nao saem NAO incluirem o par do aluno de teste (o unico que a tela mostra)', () => {
    const s = gerarSegredos();

    expect(segredosQueNaoSaem(s)).toEqual([
      s.senhaDoBanco,
      s.segredoJwt,
      s.adminEmail,
      s.adminSenha,
    ]);
    expect(segredosQueNaoSaem(s)).not.toContain(s.alunoSenha);
    expect(segredosQueNaoSaem(s)).not.toContain(s.alunoEmail);
  });

  it('deve mascarar qualquer segredo que apareca num texto', () => {
    const s = gerarSegredos();
    const texto = `falhou com ${s.senhaDoBanco} e ${s.adminSenha}; de novo ${s.senhaDoBanco}`;

    const limpo = mascarar(texto, segredosQueNaoSaem(s));

    expect(limpo).toBe('falhou com *** e ***; de novo ***');
    expect(mascarar('nada a esconder', [''])).toBe('nada a esconder');
  });
});

describe('lerOpcoes', () => {
  it('deve usar os padroes (subir, 0 tentativas, portas 8099 e 4173)', () => {
    expect(lerOpcoes([])).toEqual({
      comando: 'subir',
      tentativas: 0,
      portaApi: 8099,
      portaApp: 4173,
    });
    expect(lerOpcoes(['parar']).comando).toBe('parar');
  });

  it.each([0, 1, 45, MAXIMO_DE_TENTATIVAS])('deve aceitar --tentativas=%i', (n) => {
    expect(lerOpcoes([`--tentativas=${n}`]).tentativas).toBe(n);
  });

  it.each(['61', '100', '-1', '1.5', 'abc', '', '007', '1e2', ' 5', '99999999'])(
    'deve rejeitar --tentativas=%j com mensagem clara',
    (valor) => {
      expect(() => lerOpcoes([`--tentativas=${valor}`])).toThrow(ErroDeUso);
      expect(() => lerOpcoes([`--tentativas=${valor}`])).toThrow(/--tentativas/);
    },
  );

  it('deve aceitar as portas e rejeitar portas fora de 1024 a 65535, iguais ou opcoes desconhecidas', () => {
    expect(lerOpcoes(['--porta-api=9000', '--porta-app=9001'])).toMatchObject({
      portaApi: 9000,
      portaApp: 9001,
    });
    expect(() => lerOpcoes(['--porta-api=80'])).toThrow(/entre 1024 e 65535/);
    expect(() => lerOpcoes(['--porta-app=70000'])).toThrow(ErroDeUso);
    expect(() => lerOpcoes(['--porta-api=9000', '--porta-app=9000'])).toThrow(/diferentes/);
    expect(() => lerOpcoes(['--rede'])).toThrow(/Opção desconhecida/);
  });
});

describe('ambiente dos processos', () => {
  const s = gerarSegredos();
  const api = montarAmbienteDaApi({
    portaDoBanco: 3555,
    portaApi: 8099,
    portaApp: 4173,
    segredos: s,
  });

  it('deve montar so variaveis de ambiente de texto (nenhum valor vazio, nenhum caminho de arquivo de configuracao)', () => {
    for (const [nome, valor] of Object.entries(api)) {
      expect(typeof valor, nome).toBe('string');
      expect(valor, nome).not.toBe('');
      expect(valor, nome).not.toMatch(/\.ya?ml|\.properties|application-local/i);
    }
    expect(Object.keys(api).sort()).toEqual([
      'ADMIN_EMAIL',
      'ADMIN_SENHA',
      'CORS_ALLOWED_ORIGINS',
      'DB_PASSWORD',
      'DB_URL',
      'DB_USER',
      'JWT_SECRET',
      'SERVER_PORT',
      'TERMOS_URL',
      'TERMOS_VERSAO',
    ]);
  });

  it('deve a API aceitar so a origem do preview no CORS e usar as portas e os segredos recebidos', () => {
    expect(api.CORS_ALLOWED_ORIGINS).toBe('http://localhost:4173');
    expect(api.SERVER_PORT).toBe('8099');
    expect(api.DB_URL).toBe('jdbc:mysql://localhost:3555/etec');
    expect(api.DB_PASSWORD).toBe(s.senhaDoBanco);
    expect(api.JWT_SECRET).toBe(s.segredoJwt);
    expect(api.ADMIN_SENHA).toBe(s.adminSenha);
  });

  it('deve o front receber SO a origem publica da API (nenhum segredo vai para o build nem para o preview)', () => {
    const front = montarAmbienteDoFront(8099);

    expect(front).toEqual({ VITE_API_BASE_URL: 'http://localhost:8099' });
    for (const segredo of segredosQueNaoSaem(s))
      expect(JSON.stringify(front)).not.toContain(segredo);
  });
});
