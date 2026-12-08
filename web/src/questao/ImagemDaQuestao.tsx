import { textos } from '../textos';
import type { EstadoDaImagem } from './imagens';
import estilos from './Questao.module.css';

interface Propriedades {
  numero: number;
  url: string | null;
  estado: EstadoDaImagem;
  aoTentarDeNovo: () => void;
}

/**
 * A imagem da questão (D251). Nunca bloqueia a questão: qualquer estado deixa o texto e as alternativas à mostra. O contrato
 * ainda NÃO tem texto alternativo (bloqueio do beta), então a imagem leva um rótulo genérico (`role="img"` e `aria-label`) e um
 * aviso visível, e NUNCA um `alt` vazio, que a marcaria como decorativa.
 */
export function ImagemDaQuestao({ numero, url, estado, aoTentarDeNovo }: Propriedades) {
  if (url === null) return null;
  const rotulo = textos.questao.imagem.semDescricao(numero);

  if (estado.tipo === 'carregando') {
    return <p role="status">{textos.questao.imagem.carregando}</p>;
  }
  if (estado.tipo === 'invalida') {
    return <p role="alert">{textos.questao.imagem.invalida}</p>;
  }
  if (estado.tipo === 'falhou') {
    return (
      <div role="alert">
        <p>
          {estado.podeTentarDeNovo ? textos.questao.imagem.falhou : textos.questao.imagem.desistiu}
        </p>
        {estado.podeTentarDeNovo && (
          <button type="button" className={estilos.botao} onClick={aoTentarDeNovo}>
            {textos.questao.imagem.tentarDeNovo}
          </button>
        )}
      </div>
    );
  }
  return (
    <figure className={estilos.figura}>
      <img
        src={url}
        role="img"
        aria-label={rotulo}
        alt={rotulo}
        referrerPolicy="no-referrer"
        decoding="async"
        className={estilos.imagem}
      />
      <figcaption>{textos.questao.imagem.aviso}</figcaption>
    </figure>
  );
}
