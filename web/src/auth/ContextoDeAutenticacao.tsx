import { useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ErroDaApi } from '../api/erro';
import {
  SessaoDeOutraConta,
  type DadosDeCadastro,
  type Gerente,
  type Usuario,
} from '../sessao/gerente';

/**
 * O que a interface sabe da autenticação. O TOKEN NÃO está aqui (nem em nenhum estado do React): o access vive na memória do
 * gerente de sessão e o refresh no IndexedDB (D239). Aqui só ficam o usuário e a situação.
 */
export type EstadoDeAutenticacao =
  | { status: 'restaurando' }
  | { status: 'indisponivel' }
  | { status: 'anonimo'; aviso: 'sessao-terminou' | 'outra-conta' | null }
  | { status: 'logado'; usuario: Usuario };

interface Valor {
  /** O cliente tipado da sessão: anexa o access e renova no 401 (D242). As telas autenticadas chamam a API por ele. */
  api: Gerente['api'];
  /** O relógio do servidor da aba (D258): alimentado por cada resposta da API; o contador da prova o consulta. */
  relogio: Gerente['relogio'];
  /** A sessão terminou aqui ou em outra aba (D243, D245): quem envia dados do usuário assina isto e PARA tudo. */
  aoEncerrar: Gerente['aoEncerrar'];
  /** O id da conta desta aba, para conferir antes de enviar o que ficou pendente. */
  contaAtual: Gerente['contaAtual'];
  /** A fila de respostas e as marcas em disco (fatia 5a), o relógio local da validade e os tempos do lote. */
  armazenamentoDaFila: Gerente['armazenamentoDaFila'];
  temposDaFila: Gerente['temposDaFila'];
  agora: Gerente['agora'];
  /** Os Web Locks da UMA aba por prova (D270); undefined = sem proteção. */
  gerenciadorDeProva: Gerente['gerenciadorDeProva'];
  /** Quantas respostas ainda não enviadas a conta tem no disco (null = a leitura falhou: o logout não é bloqueado). D274. */
  pendentesDaConta: Gerente['contarPendentesDaConta'];
  /** "Sair e perder": apaga a fila e as marcas da conta inteira (nunca lança). */
  apagarFilaDaConta: Gerente['apagarFilaDaConta'];
  estado: EstadoDeAutenticacao;
  entrar(email: string, senha: string): Promise<void>;
  cadastrar(dados: DadosDeCadastro): Promise<void>;
  sair(): Promise<void>;
  tentarRestaurarDeNovo(): void;
}

const Contexto = createContext<Valor | null>(null);

export function ProvedorDeAutenticacao({
  gerente,
  children,
}: {
  gerente: Gerente;
  children: ReactNode;
}) {
  const consultas = useQueryClient();
  const [estado, setEstado] = useState<EstadoDeAutenticacao>({ status: 'restaurando' });
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    let ativo = true;
    // A sessão terminou aqui ou em outra aba: limpa os dados do usuário em cache e volta ao login (com aviso, se foi perda).
    const parar = gerente.aoEncerrar((motivo) => {
      consultas.clear();
      setEstado({
        status: 'anonimo',
        aviso:
          motivo === 'perdida'
            ? 'sessao-terminou'
            : motivo === 'outra-conta'
              ? 'outra-conta'
              : null,
      });
    });

    void (async () => {
      try {
        const resultado = await gerente.restaurar();
        if (!ativo) return;
        if (resultado === 'sem-sessao') {
          setEstado({ status: 'anonimo', aviso: null });
          void gerente.limparNaAbertura(); // sem sessão: só o vencido
        } else if (resultado === 'perdida') {
          setEstado({ status: 'anonimo', aviso: 'sessao-terminou' });
          void gerente.limparNaAbertura(); // a perda de sessão NÃO apaga a fila: só o vencido
        } else {
          const usuario = await gerente.carregarUsuario();
          void gerente.limparNaAbertura(); // com sessão: o vencido e o de conta diferente
          if (ativo) setEstado({ status: 'logado', usuario });
        }
      } catch (erro) {
        if (!ativo) return;
        // 401 e troca de conta já foram tratados pelo gerente (perda de sessão, que chegou pelo ouvinte). O resto é "tentar de novo".
        if (
          erro instanceof SessaoDeOutraConta ||
          (erro instanceof ErroDaApi && erro.status === 401)
        )
          return;
        setEstado({ status: 'indisponivel' });
      }
    })();

    return () => {
      ativo = false;
      parar();
    };
  }, [gerente, consultas, tentativa]);

  const valor = useMemo<Valor>(
    () => ({
      api: gerente.api,
      relogio: gerente.relogio,
      aoEncerrar: gerente.aoEncerrar,
      contaAtual: gerente.contaAtual,
      armazenamentoDaFila: gerente.armazenamentoDaFila,
      temposDaFila: gerente.temposDaFila,
      agora: gerente.agora,
      gerenciadorDeProva: gerente.gerenciadorDeProva,
      pendentesDaConta: gerente.contarPendentesDaConta,
      apagarFilaDaConta: gerente.apagarFilaDaConta,
      estado,
      async entrar(email, senha) {
        // O gerente só abre a sessão se o perfil (GET /me) vier; se não vier, nada fica gravado e o refresh é revogado (D245).
        setEstado({ status: 'logado', usuario: await gerente.entrar(email, senha) });
      },
      async cadastrar(dados) {
        await gerente.cadastrar(dados);
      },
      async sair() {
        await gerente.sair();
      },
      tentarRestaurarDeNovo() {
        setEstado({ status: 'restaurando' });
        setTentativa((n) => n + 1);
      },
    }),
    [estado, gerente],
  );

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useAutenticacao(): Valor {
  const valor = useContext(Contexto);
  if (valor === null) throw new Error('useAutenticacao fora do ProvedorDeAutenticacao.');
  return valor;
}
