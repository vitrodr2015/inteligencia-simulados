import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  COR_DE_FUNDO,
  desenhar,
  FAVICON_SVG,
  gerarIcones,
  ICONES,
  lerTamanhoDoPng,
} from '../../pwa/icones';

// O gerador de ícones PROVISÓRIOS (D283) em Node puro: determinístico, com os tamanhos certos, e os arquivos versionados são a saída dele.

const lerPublic = (nome: string) =>
  new Uint8Array(readFileSync(resolve(process.cwd(), 'public', nome)));

describe('gerarIcones', () => {
  const gerados = gerarIcones();

  it('deve gerar os quatro PNG com a largura e a altura certas', () => {
    expect([...gerados.keys()].sort()).toEqual(ICONES.map((i) => i.nome).sort());
    for (const pedido of ICONES) {
      const tamanho = lerTamanhoDoPng(gerados.get(pedido.nome) as Uint8Array);
      expect(tamanho, pedido.nome).toEqual({ largura: pedido.tamanho, altura: pedido.tamanho });
    }
  });

  it('deve ser DETERMINISTICO: duas geracoes dao exatamente os mesmos bytes', () => {
    const outra = gerarIcones();

    for (const [nome, bytes] of gerados)
      expect(Buffer.from(outra.get(nome) as Uint8Array).equals(Buffer.from(bytes)), nome).toBe(
        true,
      );
  });

  it('deve os PNG versionados em public/ serem exatamente o que o gerador produz (nenhum editado a mao)', () => {
    for (const [nome, bytes] of gerados) {
      expect(Buffer.from(lerPublic(nome)).equals(Buffer.from(bytes)), nome).toBe(true);
    }
  });

  it('deve o favicon versionado ser o do gerador e nao ter script nem endereco externo', () => {
    expect(Buffer.from(lerPublic('favicon.svg')).toString('utf8')).toBe(FAVICON_SVG);
    expect(FAVICON_SVG).not.toMatch(/<script|href=|xlink|http:\/\/(?!www\.w3\.org)/);
  });

  it('deve o "any" ter canto transparente e o maskable e o da Apple irem opacos ate a borda', () => {
    const alfaDoCanto = (nome: string) => {
      const pedido = ICONES.find((i) => i.nome === nome) as (typeof ICONES)[number];
      return desenhar(pedido)[3];
    };

    expect(alfaDoCanto('icone-512.png')).toBe(0);
    expect(alfaDoCanto('icone-192.png')).toBe(0);
    expect(alfaDoCanto('icone-512-maskable.png')).toBe(255);
    expect(alfaDoCanto('apple-touch-icon.png')).toBe(255);
  });

  it('deve o simbolo do maskable caber na zona segura (circulo de 80% no centro) e o fundo ter a cor combinada', () => {
    const pedido = ICONES.find((i) => i.maskable) as (typeof ICONES)[number];
    const pixels = desenhar(pedido);
    const raio = pedido.tamanho * 0.4;
    const centro = pedido.tamanho / 2;
    let brancos = 0;

    for (let y = 0; y < pedido.tamanho; y++) {
      for (let x = 0; x < pedido.tamanho; x++) {
        const i = (y * pedido.tamanho + x) * 4;
        if ((pixels[i] as number) > 128) {
          brancos++;
          expect(Math.hypot(x + 0.5 - centro, y + 0.5 - centro)).toBeLessThanOrEqual(raio);
        }
      }
    }
    expect(brancos).toBeGreaterThan(1000); // o símbolo existe
    expect([pixels[0], pixels[1], pixels[2]]).toEqual([...COR_DE_FUNDO]);
  });
});
