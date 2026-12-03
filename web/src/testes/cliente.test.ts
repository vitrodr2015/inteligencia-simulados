import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { buscarTermosVigentes, criarCliente } from '../api/cliente';
import { ErroDaApi } from '../api/erro';
import { servidor } from './servidor';

describe('cliente da API', () => {
  it('deve enviar a chamada para a URL base configurada', async () => {
    let urlRecebida = '';
    servidor.use(
      http.get('https://api.exemplo.invalid/api/v1/termos/vigente', ({ request }) => {
        urlRecebida = request.url;
        return HttpResponse.json({ versao: 'v9-exemplo', url: 'https://exemplo.invalid/termos' });
      }),
    );

    const termos = await buscarTermosVigentes(criarCliente('https://api.exemplo.invalid'));

    expect(urlRecebida).toBe('https://api.exemplo.invalid/api/v1/termos/vigente');
    expect(termos.versao).toBe('v9-exemplo');
  });

  it('deve usar a mesma origem da página quando a URL base é vazia', async () => {
    let urlRecebida = '';
    servidor.use(
      http.get(`${window.location.origin}/api/v1/termos/vigente`, ({ request }) => {
        urlRecebida = request.url;
        return HttpResponse.json({ versao: 'v1-exemplo', url: 'https://exemplo.invalid/termos' });
      }),
    );

    await buscarTermosVigentes(criarCliente(''));

    expect(urlRecebida).toBe(`${window.location.origin}/api/v1/termos/vigente`);
  });

  it('deve lançar ErroDaApi com o status e o código quando a API responde com erro', async () => {
    servidor.use(
      http.get(`${window.location.origin}/api/v1/termos/vigente`, () =>
        HttpResponse.json(
          {
            dataHora: '2026-12-03T12:00:00Z',
            status: 503,
            erro: 'Erro',
            codigo: 'RECURSO_OCUPADO',
            mensagem: 'x',
          },
          { status: 503 },
        ),
      ),
    );

    await expect(buscarTermosVigentes(criarCliente(''))).rejects.toMatchObject({
      name: 'ErroDaApi',
      status: 503,
      codigo: 'RECURSO_OCUPADO',
    });
    await expect(buscarTermosVigentes(criarCliente(''))).rejects.toBeInstanceOf(ErroDaApi);
  });

  it('deve lançar ErroDaApi sem código quando o corpo do erro não é um ErrorResponse', async () => {
    servidor.use(
      http.get(
        `${window.location.origin}/api/v1/termos/vigente`,
        () => new HttpResponse('falhou', { status: 500 }),
      ),
    );

    await expect(buscarTermosVigentes(criarCliente(''))).rejects.toMatchObject({
      status: 500,
      codigo: null,
    });
  });
});
