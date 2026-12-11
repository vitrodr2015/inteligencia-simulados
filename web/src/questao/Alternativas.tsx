import { textos } from '../textos';
import { Texto } from '../texto/Texto';
import estilos from './Questao.module.css';
import type { AlternativaParaTela } from './paraTela';

interface Propriedades {
  alternativas: readonly AlternativaParaTela[];
  /** Agrupa os rádios (um nome por questão). */
  nome: string;
  /** O id do elemento que dá nome ao grupo (por exemplo, o título e o enunciado da questão). */
  rotuloId: string;
  selecionada?: string | null;
  /** Na fatia 4a as alternativas são só leitura: sem isto, escolher não faz nada. A 4b liga o envio aqui. */
  aoEscolher?: (letra: string) => void;
  desabilitado?: boolean;
}

/** Grupo de rádios nativos, nomeado, com o rótulo "A) texto"; o texto de cada alternativa passa pelo conversor. */
export function Alternativas({
  alternativas,
  nome,
  rotuloId,
  selecionada = null,
  aoEscolher,
  desabilitado = false,
}: Propriedades) {
  return (
    <div role="radiogroup" aria-labelledby={rotuloId} className={estilos.alternativas}>
      {alternativas.map(({ letra, texto }) => (
        <label key={letra} className={estilos.alternativa}>
          <input
            type="radio"
            name={nome}
            value={letra}
            checked={selecionada === letra}
            disabled={desabilitado}
            onChange={() => aoEscolher?.(letra)}
          />
          <span className={estilos.rotulo}>
            <span className={estilos.letra} aria-hidden="true">
              {letra}
            </span>
            <span className={estilos.oculto}>{textos.questao.rotuloDaAlternativa(letra)}</span>{' '}
            <span>
              <Texto texto={texto} />
            </span>
          </span>
        </label>
      ))}
    </div>
  );
}
