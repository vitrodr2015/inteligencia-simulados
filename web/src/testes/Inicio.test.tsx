import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { App } from '../App';
import { textos } from '../textos';
import { servidor } from './servidor';

const URL_TERMOS = `${window.location.origin}/api/v1/termos/vigente`;

function renderizar(caminho = '/termos') {
  const consultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={consultas}>
      <MemoryRouter initialEntries={[caminho]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function erroDaApi(status: number, codigo: string, mensagem = 'mensagem do servidor') {
  return HttpResponse.json(
    { dataHora: '2026-12-03T12:00:00Z', status, erro: 'Erro', codigo, mensagem },
    { status },
  );
}

describe('página inicial: termos vigentes', () => {
  it('deve mostrar o estado de carregando enquanto a API não responde', async () => {
    servidor.use(http.get(URL_TERMOS, () => new Promise(() => {})));

    renderizar();

    expect(await screen.findByRole('status')).toHaveTextContent(textos.inicio.termosCarregando);
  });

  it('deve mostrar a versão e o link dos termos quando a API responde 200', async () => {
    servidor.use(
      http.get(URL_TERMOS, () =>
        HttpResponse.json({ versao: 'v1-exemplo', url: 'https://exemplo.invalid/termos' }),
      ),
    );

    renderizar();

    expect(await screen.findByText(textos.inicio.termosVersao('v1-exemplo'))).toBeInTheDocument();
    expect(screen.getByRole('link', { name: textos.inicio.termosLink })).toHaveAttribute(
      'href',
      'https://exemplo.invalid/termos',
    );
  });

  it('deve mostrar o erro do código ERRO_INTERNO quando a API responde 500', async () => {
    servidor.use(http.get(URL_TERMOS, () => erroDaApi(500, 'ERRO_INTERNO')));

    renderizar();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      textos.erros.porCodigo.ERRO_INTERNO!,
    );
  });

  it('deve decidir pelo código do erro e não pela mensagem do servidor', async () => {
    servidor.use(
      http.get(URL_TERMOS, () => erroDaApi(503, 'RECURSO_OCUPADO', 'texto qualquer do servidor')),
    );

    renderizar();

    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent(textos.erros.porCodigo.RECURSO_OCUPADO!);
    expect(alerta).not.toHaveTextContent('texto qualquer do servidor');
  });

  it('deve mostrar o texto genérico quando o 5xx não traz um ErrorResponse', async () => {
    servidor.use(
      http.get(URL_TERMOS, () => new HttpResponse('<html>Bad Gateway</html>', { status: 502 })),
    );

    renderizar();

    expect(await screen.findByRole('alert')).toHaveTextContent(textos.erros.generico);
  });

  it('deve mostrar o erro de rede quando a conexão falha', async () => {
    servidor.use(http.get(URL_TERMOS, () => HttpResponse.error()));

    renderizar();

    expect(await screen.findByRole('alert')).toHaveTextContent(textos.erros.deRede);
  });

  it('deve buscar de novo ao clicar em tentar de novo depois de um erro', async () => {
    let chamadas = 0;
    servidor.use(
      http.get(URL_TERMOS, () => {
        chamadas += 1;
        return chamadas === 1
          ? erroDaApi(500, 'ERRO_INTERNO')
          : HttpResponse.json({ versao: 'v2-exemplo', url: 'https://exemplo.invalid/termos' });
      }),
    );
    renderizar();

    await userEvent.click(
      await screen.findByRole('button', { name: textos.inicio.termosTentarDeNovo }),
    );

    expect(await screen.findByText(textos.inicio.termosVersao('v2-exemplo'))).toBeInTheDocument();
  });

  it('deve nao virar link o endereco que nao e http nem https', async () => {
    servidor.use(
      http.get(URL_TERMOS, () =>
        HttpResponse.json({ versao: 'v1-exemplo', url: 'javascript:alert(1)' }),
      ),
    );

    renderizar();

    expect(await screen.findByText(textos.inicio.termosVersao('v1-exemplo'))).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: textos.inicio.termosLink })).not.toBeInTheDocument();
  });
});
