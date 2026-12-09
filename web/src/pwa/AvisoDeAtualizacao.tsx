import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router';
import { useAutenticacao } from '../auth/ContextoDeAutenticacao';
import { ehRotaDaProva } from '../rotas';
import { textos } from '../textos';
import estilos from './Avisos.module.css';
import { podeAtualizar, type SituacaoDeProva } from './emProva';
import { useServicoDeAtualizacao } from './ContextoDoServico';
import { algumaTravaDeProva } from './travas';

/**
 * O aviso "Nova versão disponível" (D287). NUNCA aparece na prova: ele só existe se `podeAtualizar` (a rota não é da tentativa, não há
 * resposta pendente e nenhuma aba segura a trava da prova), avaliado ao mostrar e de novo no clique. "Depois" esconde até a próxima
 * checagem. O foco nunca é roubado e não há `aria-live` por segundo: o `role="status"` só muda quando o aviso aparece ou some.
 */
export function AvisoDeAtualizacao() {
  const servico = useServicoDeAtualizacao();
  const { pendentesDaConta, gerenciadorDeProva, estado: sessao } = useAutenticacao();
  const { pathname } = useLocation();
  const estado = useSyncExternalStore(servico.assinar, servico.estado);
  // O resultado da avaliação vale só para a chave (versão disponível + rota) em que foi feita: rota nova, avaliação nova.
  // A conta entra na chave: a fila é da conta, e só depois de a sessão ser restaurada se sabe quem ela é.
  const identidade = sessao.status === 'logado' ? sessao.usuario.id : sessao.status;
  const chave = `${estado.disponivel}|${pathname}|${identidade}`;
  const [avaliacao, setAvaliacao] = useState<{ chave: string; seguro: boolean } | null>(null);
  const [recusadoEm, setRecusadoEm] = useState<string | null>(null);

  const situacao = useCallback(async (): Promise<SituacaoDeProva> => {
    const [pendentes, travas] = await Promise.all([
      pendentesDaConta().catch(() => null),
      algumaTravaDeProva(gerenciadorDeProva),
    ]);
    return {
      naRotaDaProva: ehRotaDaProva(pathname),
      respostasPendentes: pendentes,
      algumaTravaDeProva: travas,
    };
  }, [pendentesDaConta, gerenciadorDeProva, pathname]);

  // Ao MOSTRAR: avalia quando há versão nova e quando a rota muda (a prova pode ter começado).
  useEffect(() => {
    if (!estado.disponivel || ehRotaDaProva(pathname) || sessao.status === 'restaurando') return;
    let ativo = true;
    void situacao().then((s) => {
      if (ativo) setAvaliacao({ chave, seguro: podeAtualizar(s) });
    });
    return () => {
      ativo = false;
    };
  }, [estado.disponivel, pathname, situacao, chave, sessao.status]);

  async function aoClicar() {
    // No CLIQUE: avalia de novo. Se virou "em prova" entre o aviso e o clique, não faz nada e diz por quê.
    const agora = await situacao();
    if (!podeAtualizar(agora)) {
      setAvaliacao({ chave, seguro: false });
      setRecusadoEm(pathname);
      return;
    }
    servico.atualizar();
  }

  const seguro =
    estado.disponivel && !ehRotaDaProva(pathname) && avaliacao?.chave === chave && avaliacao.seguro;
  const recusado = recusadoEm === pathname;

  const t = textos.pwa.atualizacao;
  const mostrar = estado.disponivel && !estado.dispensada && seguro;
  // Sem aviso, NADA é renderizado (nenhuma região vazia): o `role="status"` só existe enquanto há o que dizer.
  if (!mostrar && !recusado) return null;
  return (
    <div role="status" className={estilos.aviso}>
      {mostrar && (
        <>
          <p>{t.texto}</p>
          <button type="button" className={estilos.botao} onClick={() => void aoClicar()}>
            {t.atualizar}
          </button>{' '}
          <button type="button" className={estilos.botao} onClick={() => servico.dispensar()}>
            {t.depois}
          </button>
        </>
      )}
      {recusado && <p>{t.agoraNao}</p>}
    </div>
  );
}
