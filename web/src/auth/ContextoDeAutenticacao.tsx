import { useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ErroDaApi } from '../api/erro';
import type { DadosDeCadastro, Gerente, Usuario } from '../sessao/gerente';

/**
 * O que a interface sabe da autenticação. O TOKEN NÃO está aqui (nem em nenhum estado do React): o access vive na memória do
 * gerente de sessão e o refresh no IndexedDB (D239). Aqui só ficam o usuário e a situação.
 */
export type EstadoDeAutenticacao =
  | { status: 'restaurando' }
  | { status: 'indisponivel' }
  | { status: 'anonimo'; aviso: 'sessao-terminou' | null }
  | { status: 'logado'; usuario: Usuario };

interface Valor {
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
      setEstado({ status: 'anonimo', aviso: motivo === 'perdida' ? 'sessao-terminou' : null });
    });

    void (async () => {
      try {
        const resultado = await gerente.restaurar();
        if (!ativo) return;
        if (resultado === 'sem-sessao') {
          setEstado({ status: 'anonimo', aviso: null });
        } else if (resultado === 'perdida') {
          setEstado({ status: 'anonimo', aviso: 'sessao-terminou' });
        } else {
          const usuario = await gerente.carregarUsuario();
          if (ativo) setEstado({ status: 'logado', usuario });
        }
      } catch (erro) {
        if (!ativo) return;
        // 401 já foi tratado pelo gerente (perda de sessão, que chegou pelo ouvinte). O resto é "tentar de novo".
        if (!(erro instanceof ErroDaApi && erro.status === 401))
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
      estado,
      async entrar(email, senha) {
        await gerente.entrar(email, senha);
        try {
          setEstado({ status: 'logado', usuario: await gerente.carregarUsuario() });
        } catch (erro) {
          // Entrou mas não consegue ler o perfil: não deixa uma sessão meio aberta.
          await gerente.sair();
          throw erro;
        }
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
