import { textos } from '../textos';
import { Texto } from '../texto/Texto';
import estilos from './Questao.module.css';
import type { QuestaoParaTela } from './paraTela';

/** O "leia o texto" da questão (D11: o servidor o copia em cada questão que o usa). Sem texto, não renderiza nada. */
export function TextoDeApoio({ questao }: { questao: QuestaoParaTela }) {
  if (questao.textoApoio === null) return null;
  return (
    <div role="group" aria-label={textos.questao.textoDeApoio} className={estilos.apoio}>
      <Texto texto={questao.textoApoio} />
    </div>
  );
}
