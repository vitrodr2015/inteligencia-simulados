import { describe, expect, it, vi } from 'vitest';
import {
  criarServicoDeAtualizacao,
  ENDERECO_DO_SERVICE_WORKER,
  INTERVALO_DA_CHECAGEM_MS,
  type DependenciasDoServico,
  type WorkboxMinimo,
} from '../pwa/servicoDeAtualizacao';

// O serviço de atualização (D286, D287) com um service worker de MENTIRA: nenhum navegador. Dados FICTÍCIOS.

function criarMundo(sobrescrever: Partial<DependenciasDoServico> = {}) {
  const ouvintesDoWorker = new Map<string, () => void>();
  const worker = {
    register: vi.fn(async () => undefined),
    addEventListener: vi.fn((tipo: string, ouvinte: () => void) => {
      ouvintesDoWorker.set(tipo, ouvinte);
    }),
    messageSkipWaiting: vi.fn(),
    update: vi.fn(async () => undefined),
  };
  let checagem: (() => void) | null = null;
  let visivel: (() => void) | null = null;
  const dependencias: DependenciasDoServico = {
    producao: true,
    temServiceWorker: true,
    criarWorkbox: vi.fn((endereco: string): WorkboxMinimo => (void endereco, worker)),
    repetir: vi.fn((tarefa: () => void) => {
      checagem = tarefa;
      return () => undefined;
    }),
    aoFicarVisivel: vi.fn((tarefa: () => void) => {
      visivel = tarefa;
      return () => undefined;
    }),
    recarregar: vi.fn(),
    ...sobrescrever,
  };
  return {
    dependencias,
    worker,
    servico: criarServicoDeAtualizacao(dependencias),
    disparar: (tipo: string) => ouvintesDoWorker.get(tipo)?.(),
    checar: () => checagem?.(),
    ficouVisivel: () => visivel?.(),
  };
}

describe('registro do service worker', () => {
  it('deve NAO registrar nada fora de producao (nunca no vite dev)', () => {
    const m = criarMundo({ producao: false });

    m.servico.iniciar();

    expect(m.dependencias.criarWorkbox).not.toHaveBeenCalled();
    expect(m.servico.estado()).toEqual({ disponivel: false, dispensada: false });
  });

  it('deve NAO fazer nada quando o navegador nao tem service worker (o app funciona igual, sem aviso)', () => {
    const m = criarMundo({ temServiceWorker: false });

    m.servico.iniciar();

    expect(m.dependencias.criarWorkbox).not.toHaveBeenCalled();
    expect(m.dependencias.repetir).not.toHaveBeenCalled();
    expect(m.servico.estado().disponivel).toBe(false);
  });

  it('deve registrar /sw.js UMA vez, mesmo se iniciar for chamado de novo', () => {
    const m = criarMundo();

    m.servico.iniciar();
    m.servico.iniciar();

    expect(m.dependencias.criarWorkbox).toHaveBeenCalledTimes(1);
    expect(m.dependencias.criarWorkbox).toHaveBeenCalledWith(ENDERECO_DO_SERVICE_WORKER);
    expect(ENDERECO_DO_SERVICE_WORKER).toBe('/sw.js');
    expect(m.worker.register).toHaveBeenCalledTimes(1);
  });

  it('deve seguir sem aviso e sem erro quando o registro falha', async () => {
    const m = criarMundo();
    m.worker.register.mockRejectedValueOnce(new Error('sem permissao'));

    m.servico.iniciar();
    await Promise.resolve();

    expect(m.servico.estado().disponivel).toBe(false);
  });
});

describe('checagem de atualizacao', () => {
  it('deve procurar versao nova a cada hora e quando a aba volta a ficar visivel', () => {
    const m = criarMundo();
    m.servico.iniciar();

    expect(INTERVALO_DA_CHECAGEM_MS).toBe(3_600_000);
    expect(vi.mocked(m.dependencias.repetir).mock.calls[0]?.[1]).toBe(INTERVALO_DA_CHECAGEM_MS);
    m.checar();
    m.ficouVisivel();

    expect(m.worker.update).toHaveBeenCalledTimes(2);
  });

  it('deve seguir sem erro quando a checagem falha', async () => {
    const m = criarMundo();
    m.worker.update.mockRejectedValue(new Error('rede'));
    m.servico.iniciar();

    expect(() => m.checar()).not.toThrow();
    await Promise.resolve();
  });
});

describe('versao disponivel, "Depois" e atualizar', () => {
  it('deve marcar disponivel quando o worker novo espera e avisar quem assinou', () => {
    const m = criarMundo();
    const ouvinte = vi.fn();
    m.servico.assinar(ouvinte);
    m.servico.iniciar();

    m.disparar('waiting');

    expect(m.servico.estado()).toEqual({ disponivel: true, dispensada: false });
    expect(ouvinte).toHaveBeenCalledTimes(1);
  });

  it('deve esconder com "Depois" ate a PROXIMA checagem (e a checagem traz o aviso de volta)', () => {
    const m = criarMundo();
    m.servico.iniciar();
    m.disparar('waiting');

    m.servico.dispensar();
    expect(m.servico.estado()).toEqual({ disponivel: true, dispensada: true });
    m.checar();

    expect(m.servico.estado()).toEqual({ disponivel: true, dispensada: false });
  });

  it('deve NAO atualizar sem versao disponivel (nada vai ao worker)', () => {
    const m = criarMundo();
    m.servico.iniciar();

    m.servico.atualizar();

    expect(m.worker.messageSkipWaiting).not.toHaveBeenCalled();
  });

  it('deve pedir ao worker que assuma UMA vez e recarregar UMA vez quando ele assumir', () => {
    const m = criarMundo();
    m.servico.iniciar();
    m.disparar('waiting');

    m.servico.atualizar();
    m.servico.atualizar(); // um segundo clique não pede de novo
    expect(m.dependencias.recarregar).not.toHaveBeenCalled(); // só depois de assumir
    m.disparar('controlling');
    m.disparar('controlling'); // um segundo evento não recarrega de novo

    expect(m.worker.messageSkipWaiting).toHaveBeenCalledTimes(1);
    expect(m.dependencias.recarregar).toHaveBeenCalledTimes(1);
  });

  it('deve NAO chamar skipWaiting sozinho: so a mensagem do aluno (o worker espera)', () => {
    const m = criarMundo();
    m.servico.iniciar();
    m.disparar('waiting');
    m.checar();
    m.ficouVisivel();

    expect(m.worker.messageSkipWaiting).not.toHaveBeenCalled();
    expect(m.dependencias.recarregar).not.toHaveBeenCalled();
  });
});

describe('a instancia real (src/pwa/instancia.ts)', () => {
  it('deve NAO registrar o service worker fora do build de producao, mesmo com suporte no navegador', async () => {
    const register = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'serviceWorker', {
      value: { register, addEventListener: vi.fn(), controller: null, getRegistration: vi.fn() },
      configurable: true,
    });
    vi.resetModules();
    try {
      const { servicoReal } = await import('../pwa/instancia');

      servicoReal.iniciar();
      await Promise.resolve();

      expect(register).not.toHaveBeenCalled(); // o teste não é o build de produção (import.meta.env.PROD é falso)
      expect(servicoReal.estado()).toEqual({ disponivel: false, dispensada: false });
    } finally {
      Reflect.deleteProperty(navigator, 'serviceWorker');
    }
  });
});
