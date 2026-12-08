import { textos } from '../textos';
import { nomeNoMapa, simboloNoMapa } from './estados';
import type { FilaDeRespostas } from './FilaDeRespostas';
import estilos from './Prova.module.css';

interface Propriedades {
  questoes: readonly { questaoId: string }[];
  fila: FilaDeRespostas;
  marcadas: ReadonlySet<string>;
  atual: number;
  aoEscolher: (indice: number) => void;
}

/** Um botão por questão. O nome acessível diz tudo ("Questão 3, respondida, marcada para revisar"); o símbolo é só reforço visual. */
export function MapaDeQuestoes({ questoes, fila, marcadas, atual, aoEscolher }: Propriedades) {
  return (
    <nav aria-label={textos.tentativa.mapaNome}>
      <ol className={estilos.mapa}>
        {questoes.map((questao, indice) => {
          const info = fila.estadoDe(questao.questaoId);
          const marcada = marcadas.has(questao.questaoId);
          return (
            <li key={questao.questaoId}>
              <button
                type="button"
                className={estilos.itemDoMapa}
                aria-current={indice === atual ? 'true' : undefined}
                aria-label={textos.tentativa.nomeDoItemDoMapa(
                  indice + 1,
                  nomeNoMapa(info),
                  marcada,
                )}
                onClick={() => aoEscolher(indice)}
              >
                <span aria-hidden="true">{indice + 1}</span>
                <span aria-hidden="true" className={estilos.simbolo}>
                  {simboloNoMapa(info)}
                  {marcada ? textos.tentativa.simbolo.marcada : ''}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <p className={estilos.legenda}>{textos.tentativa.legenda}</p>
    </nav>
  );
}
