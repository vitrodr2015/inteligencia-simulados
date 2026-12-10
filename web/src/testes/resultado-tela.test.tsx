import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { App } from '../App';
import { chaveDoResultado } from '../resultado/api';
import { textos } from '../textos';
import {
  criarAba,
  EMAIL_FICTICIO,
  erroDaApi,
  parDeTokens,
  SENHA_FICTICIA,
  TOKEN_DE_REFRESH,
  url,
  USUARIO_FICTICIO,
} from './ajudas';
import { servidor } from './servidor';

// A tela do resultado inteira (fatia 6a), com o msw (qualquer chamada sem handler FALHA o teste). Conteúdo FICTÍCIO.

const REFRESH = url('/api/v1/auth/refresh');
const SIGNIN = url('/api/v1/auth/signin');
const LOGOUT = url('/api/v1/auth/logout');
const ME = url('/api/v1/me');
const PROVAS = url('/api/v1/provas');
const TENTATIVA = url('/api/v1/tentativas/:id');
const RESULTADO = url('/api/v1/tentativas/:id/resultado');

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ID = uuid(7);
const CONTA_B = '22222222-2222-4222-8222-222222222222';
const t = textos.resultado;

function questao(n: number, extra: Record<string, unknown> = {}) {
  return {
    questaoId: uuid(100 + n),
    ordem: n,
    versao: 1,
    enunciado: `Enunciado fictício ${n}`,
    textoApoio: null,
    grupoApoio: null,
    imagemUrl: null,
    alternativas: ['A', 'B', 'C', 'D', 'E'].map((letra) => ({ letra, texto: `Opção ${letra}` })),
    ...extra,
  };
}

function tentativa(status: string, extra: Record<string, unknown> = {}) {
  return {
    id: ID,
    provaId: uuid(1),
    status,
    iniciadaEm: '2026-12-08T12:00:00.000Z',
    prazoEm: '2026-12-08T13:00:00.000Z',
    finalizadaEm: status === 'EM_ANDAMENTO' ? null : '2026-12-08T12:30:00.000Z',
    nota: null,
    tempoRestanteSegundos: null,
    questoes: [1, 2, 3, 4, 5].map((n) => questao(n)),
    respostas: [],
    ...extra,
  };
}

function item(n: number, gabarito: string, marcada: string | null, explicacao: unknown = null) {
  return {
    ordem: n,
    questaoId: uuid(100 + n),
    alternativaMarcada: marcada,
    gabarito,
    correta: marcada !== null && marcada === gabarito,
    explicacao,
  };
}

/** 5 questões: 1 certa, 2 errada, 3 em branco, 4 certa, 5 errada. Os números são os da API. */
function resultado(extra: Record<string, unknown> = {}) {
  return {
    nota: 2,
    total: 5,
    acertos: 2,
    erros: 2,
    emBranco: 1,
    itens: [
      item(1, 'B', 'B', '<b>Dois</b> mais três.<br>Dá cinco.'),
      item(2, 'C', 'A', 'Seis menos quatro.'),
      item(3, 'A', null),
      item(4, 'D', 'D'),
      item(5, 'E', 'B', 'Só o oito é par.'),
    ],
    ...extra,
  };
}

interface Opcoes {
  status?: string;
  tentativaCorpo?: Record<string, unknown>;
  aoGetTentativa?: () => Response | Promise<Response>;
  aoGetResultado?: (n: number) => Response | Promise<Response>;
  corpo?: unknown;
}

function configurarServidor(opcoes: Opcoes = {}) {
  const chamadas = { tentativa: 0, resultado: 0 };
  servidor.use(
    http.get(TENTATIVA, () => {
      chamadas.tentativa++;
      if (opcoes.aoGetTentativa) return opcoes.aoGetTentativa();
      return HttpResponse.json(
        tentativa(opcoes.status ?? 'FINALIZADA', opcoes.tentativaCorpo) as never,
      );
    }),
    http.get(RESULTADO, () => {
      chamadas.resultado++;
      if (opcoes.aoGetResultado) return opcoes.aoGetResultado(chamadas.resultado);
      return HttpResponse.json((opcoes.corpo ?? resultado()) as never, {
        headers: { 'Cache-Control': 'no-store' },
      });
    }),
  );
  return chamadas;
}

async function abaLogada(canal?: string) {
  const aba = criarAba(canal ? { canal } : {});
  await aba.armazenamento.gravarSessao({
    refreshToken: TOKEN_DE_REFRESH(0),
    atualizandoDesde: null,
  });
  let renovacoes = 0;
  servidor.use(
    http.post(REFRESH, () => HttpResponse.json(parDeTokens(++renovacoes + 1))),
    http.get(ME, () => HttpResponse.json(USUARIO_FICTICIO)),
    http.post(LOGOUT, () => new HttpResponse(null, { status: 204 })),
  );
  return aba;
}

function renderizar(aba: ReturnType<typeof criarAba>, caminho = `/tentativas/${ID}/resultado`) {
  const consultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tela = render(
    <QueryClientProvider client={consultas}>
      <MemoryRouter initialEntries={[caminho]}>
        <App gerente={aba.gerente} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { consultas, ...tela };
}

const titulo = async (n: number, total = 5) => {
  const achado = await screen.findByRole('heading', {
    level: 2,
    name: textos.resultado.tituloDaQuestao(n, total),
  });
  const revisao = achado.closest('details');
  if (revisao && !revisao.open) {
    fireEvent.click(screen.getByText(textos.resultado.verAsQuestoes(total)));
  }
  return achado;
};
const aberto = async (opcoes: Opcoes = {}) => {
  const chamadas = configurarServidor(opcoes);
  const aba = await abaLogada();
  const tela = renderizar(aba);
  await titulo(1);
  return { chamadas, aba, ...tela };
};
const usuario = () => userEvent.setup({ delay: null });
/** O DOM inteiro serializado (atributos inclusos), sem usar a propriedade que a guarda proíbe. */
const html = () => new XMLSerializer().serializeToString(document.body);

describe('o resultado de uma tentativa encerrada', () => {
  it('deve mostrar o resumo da API, o estado em texto e simbolo, as alternativas e a explicacao quando a tentativa foi FINALIZADA', async () => {
    const { chamadas } = await aberto();

    expect(screen.getByRole('heading', { level: 1, name: t.titulo })).toBeVisible();
    expect(screen.getByText(t.situacaoFinalizada)).toBeVisible();
    expect(screen.getByText(textos.tentativa.final.nota('2'))).toBeVisible();
    expect(screen.getByText(textos.tentativa.final.total('5'))).toBeVisible();
    expect(screen.getByText(t.contagem('2', '2', '1'))).toBeVisible();
    // Questão 1: certa. Marcada B (certa), com a explicação e as seis marcas viradas em elementos.
    expect(screen.getByText(t.estado.certa)).toBeVisible();
    expect(screen.getByText(t.alternativa.suaCerta)).toBeVisible();
    expect(screen.getByRole('heading', { level: 3, name: t.explicacao })).toBeVisible();
    expect(screen.getByText('Dois', { selector: 'b' })).toBeVisible();
    expect(chamadas).toEqual({ tentativa: 1, resultado: 1 });
  });

  it('deve mostrar os numeros EXATAMENTE como a API deu, sem recalcular nada (valores que nao somam de proposito)', async () => {
    await aberto({
      corpo: resultado({ nota: 4, total: 9, acertos: 3, erros: 1, emBranco: 2 }),
    });

    expect(screen.getByText(textos.tentativa.final.nota('4'))).toBeVisible();
    expect(screen.getByText(textos.tentativa.final.total('9'))).toBeVisible();
    expect(screen.getByText(t.contagem('3', '1', '2'))).toBeVisible();
  });

  it('deve dizer "O tempo acabou" quando a tentativa EXPIROU', async () => {
    await aberto({ status: 'EXPIRADA' });

    expect(screen.getByText(t.situacaoExpirada)).toBeVisible();
  });

  it('deve mostrar a errada com a marcada e o gabarito, e a em branco so com o gabarito', async () => {
    await aberto();
    const u = usuario();

    await u.click(screen.getByRole('button', { name: t.proxima }));
    expect(await titulo(2)).toHaveFocus();
    expect(screen.getByText(t.estado.errada)).toBeVisible();
    expect(screen.getByText(t.alternativa.suaErrada)).toBeVisible();
    expect(screen.getByText(t.alternativa.certa)).toBeVisible();
    expect(screen.queryByText(t.alternativa.suaCerta)).toBeNull();

    await u.click(screen.getByRole('button', { name: t.proxima }));
    await titulo(3);
    expect(screen.getByText(t.estado.emBranco)).toBeVisible();
    expect(screen.getByText(t.alternativa.certa)).toBeVisible();
    expect(screen.queryByText(t.alternativa.suaErrada)).toBeNull();
    expect(screen.getByText(t.semExplicacao)).toBeVisible();
  });

  it('deve o foco ir ao h1 ao abrir', async () => {
    await aberto();

    expect(screen.getByRole('heading', { level: 1, name: t.titulo })).toHaveFocus();
  });

  it('deve mostrar a imagem da questao pelo mesmo componente (estado de carregando)', async () => {
    configurarServidor({
      tentativaCorpo: {
        questoes: [questao(1, { imagemUrl: 'https://exemplo.invalid/figura.png' })],
      },
      corpo: resultado({ itens: [item(1, 'B', 'B')], total: 1, acertos: 1, erros: 0, emBranco: 0 }),
    });
    renderizar(await abaLogada());
    await titulo(1, 1);
    expect(await screen.findByText(textos.questao.imagem.carregando)).toBeVisible();
  });
});

describe('a revisao recolhida', () => {
  it('deve comecar recolhida e abrir pelo botao "Ver todas"', async () => {
    configurarServidor();
    renderizar(await abaLogada());
    const botao = await screen.findByText(t.verAsQuestoes(5));
    const revisao = botao.closest('details')!;
    expect(revisao.open).toBe(false);

    await usuario().click(botao);

    expect(revisao.open).toBe(true);
  });

  it('deve o cartao de "Para revisar" abrir a revisao na questao e levar o foco a ela', async () => {
    configurarServidor();
    renderizar(await abaLogada());

    await usuario().click(
      await screen.findByRole('button', { name: new RegExp(t.paraRevisar.emBranco('A')) }),
    );

    const questaoAberta = screen.getByRole('heading', {
      level: 2,
      name: t.tituloDaQuestao(3, 5),
    });
    await waitFor(() => expect(questaoAberta).toHaveFocus());
    expect(questaoAberta.closest('details')!.open).toBe(true);
  });
});

describe('o filtro e a navegacao', () => {
  it('deve o filtro mostrar so as erradas e em branco, avisar a contagem e deixar o mapa so com elas', async () => {
    await aberto();
    const u = usuario();

    await u.click(screen.getByRole('radio', { name: t.filtro.erradas }));

    expect(screen.getByText(t.filtro.mostrando(3, 5))).toBeVisible();
    expect(await titulo(2)).toBeVisible(); // a primeira questão do filtro é a 2
    const mapa = screen.getByRole('navigation', { name: t.mapa.nome });
    expect(
      within(mapa)
        .getAllByRole('button')
        .map((botao) => botao.getAttribute('aria-label')),
    ).toEqual([
      t.mapa.nomeDoItem(2, t.estadoNoMapa.errada),
      t.mapa.nomeDoItem(3, t.estadoNoMapa.emBranco),
      t.mapa.nomeDoItem(5, t.estadoNoMapa.errada),
    ]);
  });

  it('deve Anterior e Proxima percorrer so as questoes do filtro', async () => {
    await aberto();
    const u = usuario();
    await u.click(screen.getByRole('radio', { name: t.filtro.erradas }));
    await titulo(2);

    expect(screen.getByRole('button', { name: t.anterior })).toBeDisabled();
    await u.click(screen.getByRole('button', { name: t.proxima }));
    await titulo(3);
    await u.click(screen.getByRole('button', { name: t.proxima }));
    await titulo(5);
    expect(screen.getByRole('button', { name: t.proxima })).toBeDisabled();
    await u.click(screen.getByRole('button', { name: t.anterior }));
    await titulo(3);
  });

  it('deve o mapa levar a uma questao e ter nome acessivel completo', async () => {
    await aberto();

    await usuario().click(
      screen.getByRole('button', { name: t.mapa.nomeDoItem(4, t.estadoNoMapa.certa) }),
    );

    expect(await titulo(4)).toHaveFocus();
  });

  it('deve dizer que nao ha o que mostrar quando o aluno gabaritou e deixar voltar a "Todas"', async () => {
    await aberto({
      corpo: resultado({
        acertos: 5,
        erros: 0,
        emBranco: 0,
        nota: 5,
        itens: [1, 2, 3, 4, 5].map((n) => item(n, 'A', 'A')),
      }),
    });
    const u = usuario();

    await u.click(screen.getByRole('radio', { name: t.filtro.erradas }));

    expect(screen.getByText(t.filtro.nenhuma)).toBeVisible();
    await u.click(screen.getByRole('button', { name: t.filtro.verTodas }));
    expect(await titulo(1)).toBeVisible();
    expect(screen.getByRole('radio', { name: t.filtro.todas })).toBeChecked();
  });
});

describe('antes de a tentativa terminar', () => {
  it('deve NAO chamar o resultado e dizer que a prova ainda nao terminou quando esta EM_ANDAMENTO', async () => {
    const chamadas = configurarServidor({ status: 'EM_ANDAMENTO' });
    renderizar(await abaLogada());

    expect(await screen.findByText(t.ainda)).toBeVisible();
    expect(screen.getByRole('link', { name: t.voltarParaAProva })).toHaveAttribute(
      'href',
      `/tentativas/${ID}`,
    );
    expect(chamadas.resultado).toBe(0);
    expect(screen.queryByText(t.alternativa.certa)).toBeNull();
    expect(screen.queryByRole('radiogroup')).toBeNull();
  });

  it('deve mostrar a mesma tela quando o resultado responde 409 TENTATIVA_EM_ANDAMENTO (corrida)', async () => {
    const chamadas = configurarServidor({
      aoGetResultado: () => erroDaApi(409, 'TENTATIVA_EM_ANDAMENTO'),
    });
    renderizar(await abaLogada());

    expect(await screen.findByText(t.ainda)).toBeVisible();
    expect(chamadas.resultado).toBe(1);
    expect(screen.queryByText(t.falhou)).toBeNull();
  });

  it('deve usar o status de AGORA e nunca o do cache: com a tentativa em andamento no cache e FINALIZADA no servidor, so pede o resultado depois', async () => {
    const chamadas = configurarServidor({ status: 'FINALIZADA' });
    const aba = await abaLogada();
    const consultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    consultas.setQueryData(['tentativa', ID], tentativa('EM_ANDAMENTO'));
    render(
      <QueryClientProvider client={consultas}>
        <MemoryRouter initialEntries={[`/tentativas/${ID}/resultado`]}>
          <App gerente={aba.gerente} />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await titulo(1);
    expect(chamadas.tentativa).toBe(1);
    expect(chamadas.resultado).toBe(1);
    expect(screen.queryByText(t.ainda)).toBeNull();
  });
});

describe('erros da busca', () => {
  it.each([
    [
      '404 da tentativa',
      { aoGetTentativa: () => erroDaApi(404, 'TENTATIVA_NAO_ENCONTRADA') },
      t.naoEncontrado,
    ],
    [
      '404 do resultado',
      { aoGetResultado: () => erroDaApi(404, 'TENTATIVA_NAO_ENCONTRADA') },
      t.naoEncontrado,
    ],
    ['403 do resultado', { aoGetResultado: () => erroDaApi(403, 'ACESSO_NEGADO') }, t.semPermissao],
    ['403 da tentativa', { aoGetTentativa: () => erroDaApi(403, 'ACESSO_NEGADO') }, t.semPermissao],
  ])('deve mostrar o texto certo quando %s', async (_nome, opcoes, texto) => {
    configurarServidor(opcoes as Opcoes);
    renderizar(await abaLogada());

    expect(await screen.findByText(texto)).toBeVisible();
    expect(screen.queryByText(t.alternativa.certa)).toBeNull();
  });

  it('deve o 503 mostrar o Retry-After so como texto e o "Tentar de novo" carregar o resultado, sem laco automatico', async () => {
    const chamadas = configurarServidor({
      aoGetResultado: (n) =>
        n === 1
          ? erroDaApi(503, 'RECURSO_OCUPADO', { retryAfter: 5 })
          : HttpResponse.json(resultado()),
    });
    renderizar(await abaLogada());

    expect(await screen.findByText(t.ocupadoComEspera(5))).toBeVisible();
    await new Promise((r) => setTimeout(r, 150));
    expect(chamadas.resultado).toBe(1); // nenhuma repetição sozinha

    await usuario().click(screen.getByRole('button', { name: t.tentarDeNovo }));
    await titulo(1);
    expect(chamadas.resultado).toBe(2);
  });

  it('deve falha de rede e 500 virarem "Tentar de novo"', async () => {
    configurarServidor({ aoGetResultado: () => HttpResponse.error() });
    renderizar(await abaLogada());

    expect(await screen.findByText(t.falhou)).toBeVisible();
    expect(screen.getByRole('button', { name: t.tentarDeNovo })).toBeVisible();
  });

  it('deve o resultado com numeros invalidos virar erro, sem inventar nota', async () => {
    configurarServidor({ corpo: resultado({ total: -3 }) });
    renderizar(await abaLogada());

    expect(await screen.findByText(t.falhou)).toBeVisible();
    expect(screen.queryByText(/Nota:/)).toBeNull();
  });

  it('deve um id que nao e UUID virar "pagina nao encontrada" sem nenhuma chamada', async () => {
    const chamadas = configurarServidor();
    renderizar(await abaLogada(), '/tentativas/nao-e-um-uuid/resultado');

    expect(
      await screen.findByRole('heading', { level: 1, name: textos.naoEncontrada.titulo }),
    ).toBeVisible();
    expect(chamadas).toEqual({ tentativa: 0, resultado: 0 });
  });
});

describe('servidor HOSTIL', () => {
  it('deve a explicacao so virar as seis marcas, sem atributo, evento nem elemento de fora', async () => {
    const hostil =
      '<script>alert(1)</script><img src=x onerror=alert(1)><a href="javascript:alert(1)">link</a>' +
      '<b onclick="x()">clique</b> <iframe src="https://x"></iframe> &lt;b&gt;texto&lt;/b&gt; <i>itálico</i>';
    await aberto({
      corpo: resultado({
        itens: [item(1, 'B', 'B', hostil), ...[2, 3, 4, 5].map((n) => item(n, 'A', 'A'))],
      }),
    });

    const secao = screen.getByRole('heading', { level: 3, name: t.explicacao }).parentElement!;
    const caixa = secao.querySelector('div')!; // só o texto da explicação (o h3 leva o id que o rotula)
    expect(
      caixa.querySelector('script, img, a, iframe, [onclick], [onerror], [href], [src]'),
    ).toBeNull();
    for (const elemento of caixa.querySelectorAll('*')) {
      if (elemento.parentElement === caixa && elemento.tagName === 'SPAN') {
        // o invólucro do próprio Texto: só a classe do módulo de estilos
        expect([...elemento.attributes].map((atributo) => atributo.name)).toEqual(['class']);
        continue;
      }
      expect(['I', 'B', 'U', 'SUP', 'SUB', 'BR']).toContain(elemento.tagName);
      expect(elemento.attributes.length).toBe(0);
    }
    expect(caixa.textContent).toContain('<b>texto</b>'); // a entidade vira o TEXTO
    expect(caixa.textContent).toContain('<script>alert(1)</script>'); // o que não é marca vira texto escapado
    expect(caixa.querySelector('i')?.textContent).toBe('itálico');
  });

  it('deve aguentar aninhamento alem do limite, explicacao de 10.000 caracteres e explicacao que nao e texto', async () => {
    const fundo = '<b>'.repeat(300) + 'miolo' + '</b>'.repeat(300);
    const longa = 'a'.repeat(10_000);
    await aberto({
      corpo: resultado({
        itens: [
          item(1, 'B', 'B', fundo),
          item(2, 'C', 'A', longa),
          item(3, 'A', null, 12345),
          item(4, 'D', 'D', { html: '<b>x</b>' }),
          item(5, 'E', 'B', ['x']),
        ],
      }),
    });
    const u = usuario();

    expect(screen.getByRole('heading', { level: 3, name: t.explicacao })).toBeVisible();
    await u.click(screen.getByRole('button', { name: t.proxima }));
    await titulo(2);
    expect(document.body.textContent).toContain(longa);
    await u.click(screen.getByRole('button', { name: t.proxima }));
    await titulo(3);
    expect(screen.getByText(t.semExplicacao)).toBeVisible(); // 12345 não é texto
    await u.click(screen.getByRole('button', { name: t.proxima }));
    await titulo(4);
    expect(screen.getByText(t.semExplicacao)).toBeVisible(); // objeto não é texto
  });

  it('deve ignorar campos extras: nada deles chega ao DOM, nem em aria-* ou data-*', async () => {
    await aberto({
      corpo: {
        ...resultado(),
        segredoDoResultado: 'VALOR-SECRETO-1',
        tempoGastoMs: 987654,
        itens: resultado().itens.map((i) => ({
          ...i,
          extra: 'VALOR-SECRETO-2',
          tempoGastoMs: 555111,
        })),
      },
    });

    expect(html()).not.toContain('VALOR-SECRETO');
    expect(html()).not.toContain('987654');
    expect(html()).not.toContain('555111');
  });

  it('deve itens que nao e lista virar erro e gabarito de duas letras virar "indisponivel" sem mostrar o gabarito', async () => {
    configurarServidor({ corpo: resultado({ itens: 'texto' }) });
    const aba = await abaLogada();
    const primeira = renderizar(aba);
    expect(await screen.findByText(t.falhou)).toBeVisible();
    primeira.unmount();

    servidor.resetHandlers();
    configurarServidor({
      corpo: resultado({
        itens: [
          { ...item(1, 'B', 'B'), gabarito: 'BC' },
          ...[2, 3, 4, 5].map((n) => item(n, 'A', 'A')),
        ],
      }),
    });
    const aba2 = await abaLogada();
    renderizar(aba2);

    await titulo(1);
    expect(screen.getByText(t.estado.indisponivel)).toBeVisible();
    expect(screen.queryByText(t.alternativa.certa)).toBeNull();
    expect(screen.queryByText(t.alternativa.suaCerta)).toBeNull();
    expect(screen.queryByRole('heading', { level: 3, name: t.explicacao })).toBeNull();
  });

  it('deve avisar quando os itens nao batem com as questoes, sem esconder o que existe (juncao pelo questaoId)', async () => {
    await aberto({
      corpo: resultado({
        itens: [
          item(1, 'B', 'B'),
          { ...item(2, 'C', 'A'), questaoId: uuid(999) }, // não é questão desta prova
          item(3, 'A', null),
          item(4, 'D', 'D'),
        ],
      }),
    });

    expect(screen.getByText(t.divergencia)).toBeVisible();
    expect(screen.getByText(t.estado.certa)).toBeVisible();
    await usuario().click(screen.getByRole('button', { name: t.proxima }));
    await titulo(2);
    expect(screen.getByText(t.estado.indisponivel)).toBeVisible(); // a questão 2 ficou sem item
    expect(screen.queryByText(t.alternativa.suaErrada)).toBeNull();
  });
});

describe('acessibilidade basica por papeis e nomes', () => {
  it('deve ter h1, h2 e h3 na ordem, radiogroup com legenda, status do filtro e nenhum role img sem nome', async () => {
    await aberto();
    const u = usuario();

    const niveis = screen.getAllByRole('heading').map((h) => Number(h.tagName.slice(1)));
    expect(niveis).toEqual([1, 2, 2, 3]); // Resultado, Revisão, Questão 1, Explicação
    expect(screen.getByRole('radiogroup', { name: t.filtro.legenda })).toBeVisible();
    await u.click(screen.getByRole('radio', { name: t.filtro.erradas }));
    expect(screen.getByRole('status')).toHaveTextContent(t.filtro.mostrando(3, 5));
    for (const imagem of screen.queryAllByRole('img')) {
      expect(imagem.getAttribute('aria-label') ?? '').not.toBe('');
    }
    expect(screen.getByRole('navigation', { name: t.mapa.nome })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.voltarParaAsProvas })).toHaveAttribute('href', '/');
  });

  // Troca DELIBERADA da 6b: na 6a este teste exigia que a tela NÃO tivesse link para o histórico (a rota era da 6b). Agora a rota existe,
  // e o teste exige exatamente UM link para ela, pelo caminho de rotas.ts, e nenhum outro caminho do histórico solto na tela.
  it('deve a tela do resultado ter UM link para o historico (via rotas.ts) quando o aluno nao veio de la', async () => {
    await aberto();

    const links = screen
      .getAllByRole('link')
      .filter((l) => l.getAttribute('href')?.includes('historico'));
    expect(links).toHaveLength(2); // o do cabeçalho ("Histórico") e o da tela ("Ver meu histórico")
    expect(screen.getByRole('link', { name: t.verMeuHistorico })).toHaveAttribute(
      'href',
      '/historico',
    );
    expect(screen.queryByRole('link', { name: t.voltarParaOHistorico })).toBeNull();
  });
});

describe('cache do resultado', () => {
  it('deve a chave levar a conta e nenhum token, e o resultado ficar so na memoria', async () => {
    const { consultas } = await aberto();

    expect(consultas.getQueryData(chaveDoResultado(USUARIO_FICTICIO.id, ID))).toBeDefined();
    const chaves = JSON.stringify(
      consultas
        .getQueryCache()
        .getAll()
        .map((q) => q.queryKey),
    );
    expect(chaves).toContain(USUARIO_FICTICIO.id);
    expect(chaves).not.toMatch(/access|refresh|bearer|token|ficticio-/i);
    expect(Object.keys(Reflect.get(window, 'local' + 'Storage') as Storage)).toEqual([]);
    expect(Object.keys(Reflect.get(window, 'session' + 'Storage') as Storage)).toEqual([]);
  });

  it('deve a conta nova NUNCA ler o resultado guardado para outra conta (a chave tem a conta)', async () => {
    const chamadas = configurarServidor();
    const aba = await abaLogada();
    const consultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    // Um resultado "vazado" de OUTRA conta no cache, com um gabarito que não existe no servidor.
    consultas.setQueryData(chaveDoResultado(CONTA_B, ID), {
      nota: 9,
      total: 9,
      acertos: 9,
      erros: 0,
      emBranco: 0,
      itens: [],
    });
    render(
      <QueryClientProvider client={consultas}>
        <MemoryRouter initialEntries={[`/tentativas/${ID}/resultado`]}>
          <App gerente={aba.gerente} />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await titulo(1);
    expect(screen.getByText(textos.tentativa.final.nota('2'))).toBeVisible();
    expect(screen.queryByText(textos.tentativa.final.nota('9'))).toBeNull();
    expect(chamadas.resultado).toBe(1);
  });

  it('deve limpar o resultado do cache no logout', async () => {
    const { consultas, aba } = await aberto();
    servidor.use(
      http.get(PROVAS, () =>
        HttpResponse.json({
          conteudo: [],
          pagina: 0,
          tamanho: 20,
          totalElementos: 0,
          totalPaginas: 0,
        }),
      ),
    );
    void aba;
    const u = usuario();

    await u.click(screen.getByRole('link', { name: t.voltarParaAsProvas }));
    await screen.findByRole('heading', { level: 1, name: /Olá/ });
    expect(consultas.getQueryData(chaveDoResultado(USUARIO_FICTICIO.id, ID))).toBeDefined();
    await u.click(screen.getByRole('button', { name: textos.painel.sair }));
    await screen.findByRole('heading', { level: 1, name: textos.entrar.titulo });

    expect(consultas.getQueryData(chaveDoResultado(USUARIO_FICTICIO.id, ID))).toBeUndefined();
    expect(consultas.getQueryCache().getAll()).toHaveLength(0);
  });

  it('deve limpar o resultado do cache quando a sessao e perdida', async () => {
    const { consultas, aba } = await aberto();
    expect(consultas.getQueryData(chaveDoResultado(USUARIO_FICTICIO.id, ID))).toBeDefined();

    await aba.gerente.perderSessao();

    await screen.findByText(textos.sessao.terminou);
    expect(consultas.getQueryData(chaveDoResultado(USUARIO_FICTICIO.id, ID))).toBeUndefined();
    expect(html()).not.toContain(t.alternativa.certa);
  });

  it('deve limpar o resultado do cache quando OUTRA conta entra em outra aba, e a conta nova fazer um GET novo', async () => {
    const canal = 'canal-do-resultado-1';
    const chamadas = configurarServidor();
    const aba = await abaLogada(canal);
    const { consultas } = renderizar(aba);
    await titulo(1);
    expect(consultas.getQueryData(chaveDoResultado(USUARIO_FICTICIO.id, ID))).toBeDefined();

    servidor.use(
      http.post(SIGNIN, () => HttpResponse.json(parDeTokens(5))),
      http.get(ME, ({ request }) =>
        HttpResponse.json(
          request.headers.get('Authorization')?.endsWith('-5')
            ? { ...USUARIO_FICTICIO, id: CONTA_B, nome: 'Aluno B' }
            : USUARIO_FICTICIO,
        ),
      ),
    );
    const outra = criarAba({ canal });
    await outra.gerente.entrar(EMAIL_FICTICIO, SENHA_FICTICIA);

    await screen.findByText(textos.sessao.outraConta);
    await waitFor(() => expect(consultas.getQueryCache().getAll()).toHaveLength(0));
    expect(consultas.getQueryData(chaveDoResultado(USUARIO_FICTICIO.id, ID))).toBeUndefined();
    expect(chamadas.resultado).toBe(1); // nada novo foi pedido por esta aba
  });
});
