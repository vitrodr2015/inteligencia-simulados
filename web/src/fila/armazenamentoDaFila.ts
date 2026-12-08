import type { Banco, RegistroDaFila, RegistroDeMarcas } from '../sessao/armazenamento';

// O armazenamento da FILA de respostas e das MARCAS de revisão (fatia 5a, D268). Dois objetos do mesmo banco da sessão (`fila` e
// `marcas`); este módulo NUNCA toca em `sessao`. Só ids públicos, letras (ou null) e carimbos de tempo: nada de token, e-mail,
// nome, gabarito, explicação, enunciado nem `tempoGastoMs`. Tudo que é lido é VALIDADO; o que não vale (forma errada, letra fora de
// A a E, tipo errado, chave que não bate com o conteúdo, vencido) é apagado e nunca reaproveitado.

export type { RegistroDaFila, RegistroDeMarcas } from '../sessao/armazenamento';

/** Quanto tempo se espera um upgrade bloqueado por outra aba antes de cair para a memória (D275). */
export const ESPERA_DO_BLOQUEIO_MS = 5000;

export const chaveDaFila = (contaId: string, tentativaId: string, questaoId: string) =>
  `${contaId}:${tentativaId}:${questaoId}`;
export const chaveDeMarcas = (contaId: string, tentativaId: string) => `${contaId}:${tentativaId}`;

export type OperacaoDaFila =
  | { readonly tipo: 'gravar'; readonly registro: RegistroDaFila }
  /** Apaga o registro SÓ se a `sequencia` gravada for exatamente esta (a última escolha nunca é apagada por uma confirmação velha). */
  | {
      readonly tipo: 'apagarSeIgual';
      readonly contaId: string;
      readonly tentativaId: string;
      readonly questaoId: string;
      readonly sequencia: number;
    }
  | { readonly tipo: 'gravarMarcas'; readonly registro: RegistroDeMarcas }
  | { readonly tipo: 'apagarMarcas'; readonly contaId: string; readonly tentativaId: string };

export interface CargaDoDisco {
  /** Só os `pendente` VÁLIDOS da conta e da tentativa pedidas. */
  readonly pendentes: readonly RegistroDaFila[];
  /** Os ids das questões marcadas para revisar. */
  readonly marcas: readonly string[];
}

export interface OpcoesDaCarga {
  /** Chamado se o upgrade do banco ficar bloqueado por outra aba (a tela mostra o pedido para fechar as outras abas). */
  aoBloquear?: () => void;
}

export interface ArmazenamentoDaFila {
  /**
   * Lê SÓ o prefixo da conta e da tentativa dadas. Antes, apaga o que venceu e o que está estragado em qualquer lugar dos dois
   * objetos (sem usar). Falha (banco bloqueado por mais de 5 s, erro do IndexedDB) lança.
   */
  carregar(
    contaId: string,
    tentativaId: string,
    agora: number,
    opcoes?: OpcoesDaCarga,
  ): Promise<CargaDoDisco>;
  /** Todas as operações do lote numa ÚNICA transação (tudo ou nada). */
  gravarLote(operacoes: readonly OperacaoDaFila[]): Promise<void>;
  /** Apaga os registros e as marcas de uma tentativa (a que o servidor já encerrou). Devolve quantos `pendente` havia. */
  descartarTentativa(contaId: string, tentativaId: string): Promise<number>;
}

const LETRA = /^[A-E]$/;

function idValido(valor: unknown): valor is string {
  return typeof valor === 'string' && valor !== '' && valor.length <= 64 && !valor.includes(':');
}
const inteiroPositivo = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 1;
const carimbo = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

/** `chave` tem de ser a que o próprio conteúdo manda: registro com chave trocada é lixo. */
export function ehRegistroDaFila(valor: unknown, chave: string): valor is RegistroDaFila {
  if (typeof valor !== 'object' || valor === null) return false;
  const r = valor as Record<string, unknown>;
  return (
    idValido(r.contaId) &&
    idValido(r.tentativaId) &&
    idValido(r.questaoId) &&
    chaveDaFila(r.contaId, r.tentativaId, r.questaoId) === chave &&
    (r.alternativa === null || (typeof r.alternativa === 'string' && LETRA.test(r.alternativa))) &&
    inteiroPositivo(r.sequencia) &&
    (r.estado === 'pendente' || r.estado === 'naoContada') &&
    carimbo(r.atualizadoEm) &&
    carimbo(r.validaAte)
  );
}

export function ehRegistroDeMarcas(valor: unknown, chave: string): valor is RegistroDeMarcas {
  if (typeof valor !== 'object' || valor === null) return false;
  const r = valor as Record<string, unknown>;
  return (
    idValido(r.contaId) &&
    idValido(r.tentativaId) &&
    chaveDeMarcas(r.contaId, r.tentativaId) === chave &&
    Array.isArray(r.questaoIds) &&
    r.questaoIds.every(idValido) &&
    carimbo(r.atualizadoEm) &&
    carimbo(r.validaAte)
  );
}

const faixaDe = (prefixo: string) => IDBKeyRange.bound(prefixo, `${prefixo}￿`);

/** O armazenamento sobre o IndexedDB (a conexão `banco` é a mesma da sessão). */
export function criarArmazenamentoDaFila(
  banco: Banco,
  esperaDoBloqueioMs: number = ESPERA_DO_BLOQUEIO_MS,
): ArmazenamentoDaFila {
  /** Abre a conexão; se o upgrade ficar bloqueado por mais de `esperaDoBloqueioMs`, desiste (NUNCA apaga o banco para destravar). */
  async function abrirComLimite(aoBloquear?: () => void) {
    const pararDeOuvir = aoBloquear ? banco.aoBloquear(aoBloquear) : () => undefined;
    let temporizador: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        banco.abrir(),
        new Promise<never>((_, rejeitar) => {
          temporizador = setTimeout(
            () => rejeitar(new Error('o banco continua bloqueado por outra aba')),
            esperaDoBloqueioMs,
          );
        }),
      ]);
    } finally {
      clearTimeout(temporizador);
      pararDeOuvir();
    }
  }

  return {
    async carregar(contaId, tentativaId, agora, opcoes) {
      const db = await abrirComLimite(opcoes?.aoBloquear);
      const tx = db.transaction(['fila', 'marcas'], 'readwrite');
      const fila = tx.objectStore('fila');
      const marcas = tx.objectStore('marcas');

      // 1) lixo em qualquer lugar: estragado ou vencido é apagado (sem usar).
      for (let cursor = await fila.openCursor(); cursor; cursor = await cursor.continue()) {
        const valor: unknown = cursor.value;
        if (!ehRegistroDaFila(valor, String(cursor.key)) || valor.validaAte < agora) {
          await cursor.delete();
        }
      }
      for (let cursor = await marcas.openCursor(); cursor; cursor = await cursor.continue()) {
        const valor: unknown = cursor.value;
        if (!ehRegistroDeMarcas(valor, String(cursor.key)) || valor.validaAte < agora) {
          await cursor.delete();
        }
      }

      // 2) o que se USA: só o prefixo da conta e da tentativa pedidas.
      const pendentes: RegistroDaFila[] = [];
      const prefixo = `${chaveDeMarcas(contaId, tentativaId)}:`;
      for (
        let cursor = await fila.openCursor(faixaDe(prefixo));
        cursor;
        cursor = await cursor.continue()
      ) {
        if (cursor.value.estado === 'pendente') pendentes.push(cursor.value);
      }
      const doDisco = await marcas.get(chaveDeMarcas(contaId, tentativaId));
      await tx.done;
      return { pendentes, marcas: doDisco ? [...doDisco.questaoIds] : [] };
    },

    async gravarLote(operacoes) {
      const db = await banco.abrir();
      const tx = db.transaction(['fila', 'marcas'], 'readwrite');
      const fila = tx.objectStore('fila');
      const marcas = tx.objectStore('marcas');
      for (const operacao of operacoes) {
        switch (operacao.tipo) {
          case 'gravar':
            await fila.put(
              operacao.registro,
              chaveDaFila(
                operacao.registro.contaId,
                operacao.registro.tentativaId,
                operacao.registro.questaoId,
              ),
            );
            break;
          case 'apagarSeIgual': {
            const chave = chaveDaFila(operacao.contaId, operacao.tentativaId, operacao.questaoId);
            const atual = await fila.get(chave);
            if (atual !== undefined && atual.sequencia === operacao.sequencia) {
              await fila.delete(chave);
            }
            break;
          }
          case 'gravarMarcas':
            await marcas.put(
              operacao.registro,
              chaveDeMarcas(operacao.registro.contaId, operacao.registro.tentativaId),
            );
            break;
          case 'apagarMarcas':
            await marcas.delete(chaveDeMarcas(operacao.contaId, operacao.tentativaId));
            break;
        }
      }
      await tx.done;
    },

    async descartarTentativa(contaId, tentativaId) {
      const db = await banco.abrir();
      const tx = db.transaction(['fila', 'marcas'], 'readwrite');
      const faixa = faixaDe(`${chaveDeMarcas(contaId, tentativaId)}:`);
      const quantos = await tx.objectStore('fila').count(faixa);
      await tx.objectStore('fila').delete(faixa);
      await tx.objectStore('marcas').delete(chaveDeMarcas(contaId, tentativaId));
      await tx.done;
      return quantos;
    },
  };
}

/** O mesmo contrato, só em memória: o padrão de quem não passa um armazenamento (e o que vale quando o IndexedDB falha). */
export function criarArmazenamentoDaFilaEmMemoria(): ArmazenamentoDaFila {
  const fila = new Map<string, RegistroDaFila>();
  const marcas = new Map<string, RegistroDeMarcas>();
  return {
    carregar(contaId, tentativaId, agora) {
      for (const [chave, valor] of [...fila]) if (valor.validaAte < agora) fila.delete(chave);
      for (const [chave, valor] of [...marcas]) if (valor.validaAte < agora) marcas.delete(chave);
      const prefixo = `${chaveDeMarcas(contaId, tentativaId)}:`;
      const pendentes = [...fila]
        .filter(([chave, valor]) => chave.startsWith(prefixo) && valor.estado === 'pendente')
        .map(([, valor]) => valor);
      const doDisco = marcas.get(chaveDeMarcas(contaId, tentativaId));
      return Promise.resolve({ pendentes, marcas: doDisco ? [...doDisco.questaoIds] : [] });
    },
    gravarLote(operacoes) {
      for (const operacao of operacoes) {
        if (operacao.tipo === 'gravar') {
          const { registro } = operacao;
          fila.set(
            chaveDaFila(registro.contaId, registro.tentativaId, registro.questaoId),
            registro,
          );
        } else if (operacao.tipo === 'apagarSeIgual') {
          const chave = chaveDaFila(operacao.contaId, operacao.tentativaId, operacao.questaoId);
          if (fila.get(chave)?.sequencia === operacao.sequencia) fila.delete(chave);
        } else if (operacao.tipo === 'gravarMarcas') {
          const { registro } = operacao;
          marcas.set(chaveDeMarcas(registro.contaId, registro.tentativaId), registro);
        } else {
          marcas.delete(chaveDeMarcas(operacao.contaId, operacao.tentativaId));
        }
      }
      return Promise.resolve();
    },
    descartarTentativa(contaId, tentativaId) {
      const prefixo = `${chaveDeMarcas(contaId, tentativaId)}:`;
      let quantos = 0;
      for (const chave of [...fila.keys()]) {
        if (chave.startsWith(prefixo)) {
          fila.delete(chave);
          quantos += 1;
        }
      }
      marcas.delete(chaveDeMarcas(contaId, tentativaId));
      return Promise.resolve(quantos);
    },
  };
}
