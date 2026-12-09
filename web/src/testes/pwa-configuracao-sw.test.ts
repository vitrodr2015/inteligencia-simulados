import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  NEGADOS_NO_FALLBACK,
  OPCOES_DO_WORKBOX,
  PADROES_DO_SHELL,
} from '../../pwa/configuracaoDoSw';

// A configuração do service worker (D286), lida como OBJETO (o mesmo que o vite.config.ts usa) e como texto do vite.config.ts. Dados FICTÍCIOS.

const negado = (caminho: string) => NEGADOS_NO_FALLBACK.some((padrao) => padrao.test(caminho));
const viteConfig = readFileSync(resolve(process.cwd(), 'vite.config.ts'), 'utf8');

describe('OPCOES_DO_WORKBOX', () => {
  it('deve precachear SO o shell: index.html, assets com hash, manifesto, icones e favicon', () => {
    expect(OPCOES_DO_WORKBOX.globPatterns).toEqual([...PADROES_DO_SHELL]);
    expect([...PADROES_DO_SHELL]).toEqual([
      'index.html',
      'assets/**/*.{js,css}',
      'manifest.webmanifest',
      'icone-*.png',
      'apple-touch-icon.png',
      'favicon.svg',
    ]);
    for (const padrao of PADROES_DO_SHELL) {
      expect(padrao, padrao).not.toMatch(/api|resultado|historico|questao/i);
      expect(padrao.startsWith('**'), padrao).toBe(false); // nenhum padrão genérico que pegue tudo
    }
  });

  it('deve NAO ter runtimeCaching (nada de dados, imagens de questao nem API passa pelo cache do worker)', () => {
    expect(OPCOES_DO_WORKBOX).not.toHaveProperty('runtimeCaching');
    expect(OPCOES_DO_WORKBOX).not.toHaveProperty('offlineGoogleAnalytics');
  });

  it('deve NAO pular a espera sozinho nem tomar o controle das abas, e limpar os caches antigos', () => {
    expect(OPCOES_DO_WORKBOX.skipWaiting).toBe(false);
    expect(OPCOES_DO_WORKBOX.clientsClaim).toBe(false);
    expect(OPCOES_DO_WORKBOX.cleanupOutdatedCaches).toBe(true);
  });

  it('deve usar o index.html como fallback de navegacao e negar /api e qualquer caminho de arquivo', () => {
    expect(OPCOES_DO_WORKBOX.navigateFallback).toBe('/index.html');
    expect(OPCOES_DO_WORKBOX.navigateFallbackDenylist).toEqual([...NEGADOS_NO_FALLBACK]);
    for (const caminho of [
      '/api',
      '/api/',
      '/api/v1/provas',
      '/api/v1/tentativas/x/resultado',
      '/sw.js',
      '/manifest.webmanifest',
      '/assets/index-abc.js',
      '/icone-192.png',
      '/favicon.svg',
      '/workbox-abc.js',
    ]) {
      expect(negado(caminho), caminho).toBe(true);
    }
  });

  it('deve deixar o shell abrir nas rotas do app (nao nega /, /historico, /tentativas/... nem o resultado)', () => {
    for (const caminho of [
      '/',
      '/entrar',
      '/cadastro',
      '/termos',
      '/historico',
      '/tentativas/abc',
      '/tentativas/abc/resultado',
      '/apis-nao',
    ]) {
      expect(negado(caminho), caminho).toBe(false);
    }
  });
});

describe('vite.config.ts', () => {
  it('deve registrar o plugin em generateSW, modo prompt, SEM registro injetado, SEM outro manifesto e SEM service worker no dev', () => {
    expect(viteConfig).toContain("strategies: 'generateSW'");
    expect(viteConfig).toContain("registerType: 'prompt'");
    expect(viteConfig).toContain('injectRegister: false');
    expect(viteConfig).toContain('manifest: false');
    expect(viteConfig).toContain('workbox: OPCOES_DO_WORKBOX');
    expect(viteConfig).toContain('devOptions: { enabled: false }');
  });

  it('deve NAO conter autoUpdate, skipWaiting, clientsClaim nem runtimeCaching soltos no vite.config.ts', () => {
    for (const termo of ['autoUpdate', 'skipWaiting', 'clientsClaim', 'runtimeCaching']) {
      expect(viteConfig, termo).not.toContain(termo);
    }
  });
});
