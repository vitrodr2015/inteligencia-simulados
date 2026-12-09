import { deflateSync } from 'node:zlib';

// Os ícones PROVISÓRIOS do app (D283), desenhados por formas simples em Node puro (zlib, sem dependência): um quadrado azul-marinho
// (#0b1f3a, a cor do cabeçalho do próprio app) com um ✓ (sinal de certo) branco desenhado como polígono. NÃO é o logotipo, o nome gráfico nem as
// cores oficiais da ETEC ou do Centro Paula Souza. A arte DEFINITIVA é do responsável pelo produto: trocar os PNG de web/public/.
// A saída é DETERMINÍSTICA (mesmos bytes sempre): a guarda confere que os PNG versionados são exatamente o que este código gera.

export const COR_DE_FUNDO = [0x0b, 0x1f, 0x3a] as const;
const COR_DO_SIMBOLO = [0xff, 0xff, 0xff] as const;

export interface PedidoDeIcone {
  readonly nome: string;
  readonly tamanho: number;
  /** Maskable: fundo até a borda (o sistema recorta) e símbolo dentro da zona segura. */
  readonly maskable: boolean;
  /** Cantos arredondados transparentes (só os ícones "any"; o maskable e o da Apple vão até a borda). */
  readonly cantosArredondados: boolean;
}

export const ICONES: readonly PedidoDeIcone[] = [
  { nome: 'icone-192.png', tamanho: 192, maskable: false, cantosArredondados: true },
  { nome: 'icone-512.png', tamanho: 512, maskable: false, cantosArredondados: true },
  { nome: 'icone-512-maskable.png', tamanho: 512, maskable: true, cantosArredondados: false },
  { nome: 'apple-touch-icon.png', tamanho: 180, maskable: false, cantosArredondados: false },
];

/** Os vértices do ✓ em um quadrado de 100 x 100 (a ordem desenha o contorno). O desenho é neutro: não lembra letra nem número. */
const VERTICES_DO_CHECK: readonly (readonly [number, number])[] = [
  [24, 52],
  [33, 43],
  [43, 53],
  [67, 27],
  [76, 36],
  [43, 71],
];

/** O mesmo desenho, em SVG, escrito à mão (o favicon). Os pontos são os de `VERTICES_DO_CHECK`. */
export const FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" role="img" aria-label="Simulados">
  <rect width="100" height="100" rx="14" fill="#0b1f3a"/>
  <polygon points="${VERTICES_DO_CHECK.map(([x, y]) => `${x},${y}`).join(' ')}" fill="#ffffff"/>
</svg>
`;

/** O ponto (frações do lado, 0 a 1) está dentro do ✓? Regra par-ímpar (o polígono não é convexo). */
function dentroDoCheck(x: number, y: number): boolean {
  let dentro = false;
  const total = VERTICES_DO_CHECK.length;
  for (let i = 0, j = total - 1; i < total; j = i++) {
    const [xi, yi] = VERTICES_DO_CHECK[i] as readonly [number, number];
    const [xj, yj] = VERTICES_DO_CHECK[j] as readonly [number, number];
    if (
      yi / 100 > y !== yj / 100 > y &&
      x < ((xj - xi) / 100) * ((y - yi / 100) / ((yj - yi) / 100)) + xi / 100
    ) {
      dentro = !dentro;
    }
  }
  return dentro;
}

/** Cobertura (0 a 1) do ponto de um canto arredondado de raio `r` (em frações do lado). */
function dentroDoQuadrado(x: number, y: number, r: number): boolean {
  const cx = x < r ? r : x > 1 - r ? 1 - r : x;
  const cy = y < r ? r : y > 1 - r ? 1 - r : y;
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

const AMOSTRAS = 4; // 4 x 4 por pixel (serrilhado suavizado)

/** Desenha o ícone: RGBA, `tamanho` x `tamanho`. */
export function desenhar(pedido: PedidoDeIcone): Uint8Array {
  const { tamanho, maskable, cantosArredondados } = pedido;
  // No maskable o símbolo cabe na zona segura (círculo de 80% no centro): o ✓ encolhe para ~86%, centrado.
  const escala = maskable ? 0.86 : 1;
  const pixels = new Uint8Array(tamanho * tamanho * 4);
  for (let py = 0; py < tamanho; py++) {
    for (let px = 0; px < tamanho; px++) {
      let fundo = 0;
      let simbolo = 0;
      for (let sy = 0; sy < AMOSTRAS; sy++) {
        for (let sx = 0; sx < AMOSTRAS; sx++) {
          const x = (px + (sx + 0.5) / AMOSTRAS) / tamanho;
          const y = (py + (sy + 0.5) / AMOSTRAS) / tamanho;
          if (!cantosArredondados || dentroDoQuadrado(x, y, 0.14)) fundo++;
          if (dentroDoCheck((x - 0.5) / escala + 0.5, (y - 0.5) / escala + 0.5)) simbolo++;
        }
      }
      const total = AMOSTRAS * AMOSTRAS;
      const cobertura = fundo / total;
      const mistura = fundo === 0 ? 0 : Math.min(1, simbolo / fundo);
      const i = (py * tamanho + px) * 4;
      for (let canal = 0; canal < 3; canal++) {
        pixels[i + canal] = Math.round(
          (COR_DE_FUNDO[canal] as number) * (1 - mistura) +
            (COR_DO_SIMBOLO[canal] as number) * mistura,
        );
      }
      pixels[i + 3] = Math.round(cobertura * 255);
    }
  }
  return pixels;
}

const TABELA_DO_CRC = (() => {
  const tabela = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    tabela[n] = c >>> 0;
  }
  return tabela;
})();

function crc32(dados: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of dados) c = (TABELA_DO_CRC[(c ^ byte) & 0xff] as number) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function bloco(tipo: string, dados: Uint8Array): Uint8Array {
  const saida = new Uint8Array(12 + dados.length);
  const visao = new DataView(saida.buffer);
  visao.setUint32(0, dados.length);
  for (let i = 0; i < 4; i++) saida[4 + i] = tipo.charCodeAt(i);
  saida.set(dados, 8);
  visao.setUint32(8 + dados.length, crc32(saida.subarray(4, 8 + dados.length)));
  return saida;
}

/** Codifica RGBA 8 bits em PNG (filtro 0, zlib nível 9). Mesma entrada, mesmos bytes. */
export function codificarPng(pixels: Uint8Array, tamanho: number): Uint8Array {
  const cabecalho = new Uint8Array(13);
  const visao = new DataView(cabecalho.buffer);
  visao.setUint32(0, tamanho);
  visao.setUint32(4, tamanho);
  cabecalho[8] = 8; // 8 bits por canal
  cabecalho[9] = 6; // RGBA
  const linhas = new Uint8Array(tamanho * (1 + tamanho * 4));
  for (let y = 0; y < tamanho; y++) {
    const origem = y * tamanho * 4;
    const destino = y * (1 + tamanho * 4);
    linhas[destino] = 0;
    linhas.set(pixels.subarray(origem, origem + tamanho * 4), destino + 1);
  }
  const partes = [
    Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),
    bloco('IHDR', cabecalho),
    bloco('IDAT', new Uint8Array(deflateSync(linhas, { level: 9 }))),
    bloco('IEND', new Uint8Array(0)),
  ];
  const saida = new Uint8Array(partes.reduce((soma, parte) => soma + parte.length, 0));
  let posicao = 0;
  for (const parte of partes) {
    saida.set(parte, posicao);
    posicao += parte.length;
  }
  return saida;
}

/** Os PNG de todos os ícones (nome do arquivo para os bytes). */
export function gerarIcones(): Map<string, Uint8Array> {
  return new Map(
    ICONES.map((pedido) => [pedido.nome, codificarPng(desenhar(pedido), pedido.tamanho)]),
  );
}

/** Largura e altura de um PNG, lidas do bloco IHDR (sem biblioteca). null se não for PNG. */
export function lerTamanhoDoPng(bytes: Uint8Array): { largura: number; altura: number } | null {
  const assinatura = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length < 24 || !assinatura.every((valor, i) => bytes[i] === valor)) return null;
  const visao = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tipo = String.fromCharCode(
    bytes[12] as number,
    bytes[13] as number,
    bytes[14] as number,
    bytes[15] as number,
  );
  if (tipo !== 'IHDR') return null;
  return { largura: visao.getUint32(16), altura: visao.getUint32(20) };
}
