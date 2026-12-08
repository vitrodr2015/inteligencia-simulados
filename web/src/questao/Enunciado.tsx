import { Texto } from '../texto/Texto';
import estilos from './Questao.module.css';
import type { QuestaoParaTela } from './paraTela';

/** O enunciado da questão (só o texto; o título "Questão N de M" é da tela). O `id` serve de rótulo do grupo de alternativas. */
export function Enunciado({ questao, id }: { questao: QuestaoParaTela; id?: string }) {
  return (
    <div id={id} className={estilos.enunciado}>
      <Texto texto={questao.enunciado} />
    </div>
  );
}
