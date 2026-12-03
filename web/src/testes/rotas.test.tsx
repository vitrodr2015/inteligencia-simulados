import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import indexHtml from '../../index.html?raw';
import { App } from '../App';
import { textos } from '../textos';
import { servidor } from './servidor';

function renderizar(caminho: string) {
  servidor.use(
    http.get(`${window.location.origin}/api/v1/termos/vigente`, () =>
      HttpResponse.json({ versao: 'v1-exemplo', url: 'https://exemplo.invalid/termos' }),
    ),
  );
  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={[caminho]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('rotas e layout', () => {
  it('deve mostrar a página de termos na rota /termos', async () => {
    renderizar('/termos');

    expect(
      await screen.findByRole('heading', { level: 1, name: textos.inicio.titulo }),
    ).toBeInTheDocument();
  });

  it('deve mostrar a página 404 em uma rota que não existe', () => {
    renderizar('/nao-existe');

    expect(
      screen.getByRole('heading', { level: 1, name: textos.naoEncontrada.titulo }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: textos.naoEncontrada.voltar })).toHaveAttribute(
      'href',
      '/',
    );
  });

  it('deve ter os landmarks da página e o link de pular para o conteúdo', () => {
    renderizar('/nao-existe');

    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: textos.app.pularParaOConteudo })).toHaveAttribute(
      'href',
      '#conteudo',
    );
  });

  it('deve trocar o título da aba conforme a página', () => {
    renderizar('/nao-existe');

    expect(document.title).toBe(`${textos.naoEncontrada.titulo} | ${textos.app.nome}`);
  });

  it('deve declarar a língua pt-BR e um título no index.html', () => {
    expect(indexHtml).toContain('<html lang="pt-BR">');
    expect(indexHtml).toMatch(/<title>[^<]+<\/title>/);
  });
});
