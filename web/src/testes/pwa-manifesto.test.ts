import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ICONES, lerTamanhoDoPng } from '../../pwa/icones';

// O manifesto do app (D283), lido como JSON, e as tags do index.html. Arte PROVISÓRIA (docs).

const lerPublic = (nome: string) => readFileSync(resolve(process.cwd(), 'public', nome));
const manifesto = JSON.parse(lerPublic('manifest.webmanifest').toString('utf8')) as Record<
  string,
  unknown
>;
const indice = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');

describe('manifest.webmanifest', () => {
  it('deve ter os campos de identidade combinados', () => {
    expect(manifesto).toMatchObject({
      id: '/',
      name: 'Simulados ETEC',
      short_name: 'Simulados',
      start_url: '/',
      scope: '/',
      display: 'standalone',
      lang: 'pt-BR',
      dir: 'ltr',
      theme_color: '#0b1f3a',
      background_color: '#ffffff',
    });
  });

  it('deve NAO travar a orientacao e nao ter atalhos (fora do escopo)', () => {
    expect(manifesto).not.toHaveProperty('orientation');
    expect(manifesto).not.toHaveProperty('shortcuts');
  });

  it('deve ter os icones 192 e 512 (any) e o 512 maskable, todos PNG', () => {
    const icones = manifesto.icons as {
      src: string;
      sizes: string;
      type: string;
      purpose: string;
    }[];

    expect(icones.map((i) => `${i.sizes}:${i.purpose}`)).toEqual([
      '192x192:any',
      '512x512:any',
      '512x512:maskable',
    ]);
    for (const icone of icones) expect(icone.type).toBe('image/png');
  });

  it('deve cada icone citado existir em public/ com a largura e a altura declaradas (IHDR do PNG)', () => {
    const icones = manifesto.icons as { src: string; sizes: string }[];

    for (const icone of icones) {
      const tamanho = lerTamanhoDoPng(new Uint8Array(lerPublic(icone.src.replace(/^\//, ''))));
      expect(tamanho, icone.src).not.toBeNull();
      expect(`${tamanho?.largura}x${tamanho?.altura}`, icone.src).toBe(icone.sizes);
    }
  });

  it('deve o start_url estar dentro do scope e as cores serem hexadecimais', () => {
    expect((manifesto.start_url as string).startsWith(manifesto.scope as string)).toBe(true);
    expect(manifesto.theme_color).toMatch(/^#[0-9a-f]{6}$/);
    expect(manifesto.background_color).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe('index.html', () => {
  it('deve ligar o manifesto, a cor do tema, o favicon e o icone da Apple', () => {
    expect(indice).toContain('<link rel="manifest" href="/manifest.webmanifest" />');
    expect(indice).toContain('<meta name="theme-color" content="#0b1f3a" />');
    expect(indice).toContain('<link rel="icon" type="image/svg+xml" href="/favicon.svg" />');
    expect(indice).toContain('<link rel="apple-touch-icon" href="/apple-touch-icon.png" />');
  });

  it('deve o icone da Apple existir com 180 x 180', () => {
    const t = lerTamanhoDoPng(new Uint8Array(lerPublic('apple-touch-icon.png')));

    expect(t).toEqual({ largura: 180, altura: 180 });
    expect(ICONES.some((i) => i.nome === 'apple-touch-icon.png')).toBe(true);
  });
});
