import { useMemo, type ReactElement, type ReactNode } from 'react';
import { analisar, type No, type TagDeMarcacao } from './conversor';
import estilos from './Texto.module.css';

/**
 * Mapa FECHADO de seis componentes (D250): é o único caminho de um texto de questão até o DOM. Cada elemento nasce de um
 * literal escrito aqui, sem nenhuma propriedade além dos filhos: um atributo, um `href`, um `style` ou um evento NÃO PODEM
 * existir. O nome da tag nunca vem do texto.
 */
const ELEMENTOS: Readonly<
  Record<TagDeMarcacao, (props: { children?: ReactNode }) => ReactElement>
> = Object.freeze({
  b: ({ children }) => <b>{children}</b>,
  u: ({ children }) => <u>{children}</u>,
  i: ({ children }) => <i>{children}</i>,
  sup: ({ children }) => <sup>{children}</sup>,
  sub: ({ children }) => <sub>{children}</sub>,
});

function renderizarNo(no: No, chave: number): ReactNode {
  if (no.tipo === 'texto') return no.valor; // o React escapa o texto
  if (no.tipo === 'br') return <br key={chave} />;
  // Defesa em profundidade: um nó de tipo que não está no mapa não vira elemento nenhum.
  if (!Object.hasOwn(ELEMENTOS, no.tipo)) return null;
  const Elemento = ELEMENTOS[no.tipo];
  return <Elemento key={chave}>{no.filhos.map(renderizarNo)}</Elemento>;
}

/** Renderiza uma árvore já analisada. Exportado para testar o mapa fechado com nós hostis. */
export function NosDeTexto({ nos }: { nos: readonly No[] }) {
  return <>{nos.map(renderizarNo)}</>;
}

/**
 * Texto de questão (enunciado, texto de apoio, alternativa). As quebras de linha do texto são preservadas
 * (`white-space: pre-line`, D250: o servidor aceita `\n`) e o `<br>` também quebra a linha.
 */
export function Texto({ texto }: { texto: string }) {
  const nos = useMemo(() => analisar(texto), [texto]);
  return (
    <span className={estilos.texto}>
      <NosDeTexto nos={nos} />
    </span>
  );
}
