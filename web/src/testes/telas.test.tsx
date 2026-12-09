import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { textos } from '../textos';
import {
  criarAba,
  EMAIL_FICTICIO,
  erroDaApi,
  parDeTokens,
  relogio,
  SENHA_FICTICIA,
  TOKEN_DE_REFRESH,
  url,
  USUARIO_FICTICIO,
} from './ajudas';
import { servidor } from './servidor';

const REFRESH = url('/api/v1/auth/refresh');
const SIGNIN = url('/api/v1/auth/signin');
const REGISTRO = url('/api/v1/auth/register');
const LOGOUT = url('/api/v1/auth/logout');
const ME = url('/api/v1/me');
const PROVAS = url('/api/v1/provas');
const TERMOS = url('/api/v1/termos/vigente');
const TERMOS_FICTICIOS = { versao: 'v1-exemplo', url: 'https://exemplo.invalid/termos' };
const esperar = (ms: number) => new Promise((resolver) => setTimeout(resolver, ms));

function renderizar(caminho: string, aba = criarAba(), comTermos = true) {
  const consultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  if (comTermos) servidor.use(http.get(TERMOS, () => HttpResponse.json(TERMOS_FICTICIOS)));
  const resultado = render(
    <QueryClientProvider client={consultas}>
      <MemoryRouter initialEntries={[caminho]}>
        <App gerente={aba.gerente} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...resultado, aba, consultas };
}

/** Um servidor em que o signin, o refresh e o /me funcionam com o usuário fictício. */
function apiQueFunciona() {
  servidor.use(
    http.post(SIGNIN, () => HttpResponse.json(parDeTokens(1))),
    http.post(REFRESH, () => HttpResponse.json(parDeTokens(2))),
    http.get(ME, () => HttpResponse.json(USUARIO_FICTICIO)),
    http.post(LOGOUT, () => new HttpResponse(null, { status: 204 })),
    // A página inicial do aluno lista as provas (fatia 3): aqui, uma lista vazia.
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
}

async function preencherEntrada(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.type(screen.getByLabelText(textos.entrar.email), EMAIL_FICTICIO);
  await usuario.type(screen.getByLabelText(textos.entrar.senha), SENHA_FICTICIA);
}

describe('restauração da sessão ao abrir o app', () => {
  it('deve mostrar "restaurando" sem piscar a tela de login e depois o "Olá, nome"', async () => {
    const aba = criarAba();
    await aba.armazenamento.gravarSessao({
      refreshToken: TOKEN_DE_REFRESH(0),
      atualizandoDesde: null,
    });
    apiQueFunciona();

    renderizar('/', aba);

    expect(screen.getByRole('status')).toHaveTextContent(textos.sessao.restaurando);
    expect(screen.queryByRole('heading', { name: textos.entrar.titulo })).not.toBeInTheDocument();
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: textos.painel.titulo(USUARIO_FICTICIO.nome),
      }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: textos.entrar.titulo })).not.toBeInTheDocument();
  });

  it('deve ir ao login quando não há sessão gravada', async () => {
    renderizar('/');

    expect(
      await screen.findByRole('heading', { level: 1, name: textos.entrar.titulo }),
    ).toBeInTheDocument();
    expect(screen.queryByText(textos.sessao.terminou)).not.toBeInTheDocument();
  });

  it('deve ir ao login com o aviso "sua sessão terminou" quando o marcador é antigo, sem chamar a API', async () => {
    const aba = criarAba();
    await aba.armazenamento.gravarSessao({
      refreshToken: TOKEN_DE_REFRESH(0),
      atualizandoDesde: relogio.agora - 60_000,
    });

    renderizar('/', aba);

    expect(await screen.findByText(textos.sessao.terminou)).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: textos.entrar.titulo }),
    ).toBeInTheDocument();
    expect(await aba.armazenamento.lerSessao()).toBeNull();
  });

  it('deve ir ao login com o aviso quando o refresh é recusado (TOKEN_INVALIDO)', async () => {
    const aba = criarAba();
    await aba.armazenamento.gravarSessao({
      refreshToken: TOKEN_DE_REFRESH(0),
      atualizandoDesde: null,
    });
    servidor.use(http.post(REFRESH, () => erroDaApi(401, 'TOKEN_INVALIDO')));

    renderizar('/', aba);

    expect(await screen.findByText(textos.sessao.terminou)).toBeInTheDocument();
  });

  it('deve oferecer "tentar de novo" sem perder a sessão quando a rede cai na restauração', async () => {
    const aba = criarAba();
    await aba.armazenamento.gravarSessao({
      refreshToken: TOKEN_DE_REFRESH(0),
      atualizandoDesde: null,
    });
    servidor.use(http.post(REFRESH, () => HttpResponse.error(), { once: true }));
    apiQueFunciona();
    // O servidor de mentira devolve erro de rede só na primeira vez; as seguintes vêm de apiQueFunciona.
    servidor.use(http.post(REFRESH, () => HttpResponse.error(), { once: true }));

    renderizar('/', aba);

    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent(textos.sessao.indisponivel);
    expect(await aba.armazenamento.lerSessao()).not.toBeNull();

    await userEvent
      .setup()
      .click(within(alerta).getByRole('button', { name: textos.sessao.tentarDeNovo }));

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: textos.painel.titulo(USUARIO_FICTICIO.nome),
      }),
    ).toBeInTheDocument();
  });
});

describe('rota protegida', () => {
  it('deve mandar o anônimo ao login e voltar para a página pedida depois de entrar', async () => {
    apiQueFunciona();
    const usuario = userEvent.setup({ delay: null });
    renderizar('/');

    expect(
      await screen.findByRole('heading', { level: 1, name: textos.entrar.titulo }),
    ).toBeInTheDocument();
    await preencherEntrada(usuario);
    await usuario.click(screen.getByRole('button', { name: textos.entrar.enviar }));

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: textos.painel.titulo(USUARIO_FICTICIO.nome),
      }),
    ).toBeInTheDocument();
  });

  it('deve mostrar "Olá, nome" e o botão Sair para quem está logado', async () => {
    const aba = criarAba();
    await aba.armazenamento.gravarSessao({
      refreshToken: TOKEN_DE_REFRESH(0),
      atualizandoDesde: null,
    });
    apiQueFunciona();

    renderizar('/', aba);

    expect(
      await screen.findByRole('heading', { level: 1, name: `Olá, ${USUARIO_FICTICIO.nome}` }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: textos.painel.sair })).toBeInTheDocument();
  });

  it('deve mandar quem já está logado de /entrar para o início', async () => {
    const aba = criarAba();
    await aba.armazenamento.gravarSessao({
      refreshToken: TOKEN_DE_REFRESH(0),
      atualizandoDesde: null,
    });
    apiQueFunciona();

    renderizar('/entrar', aba);

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: textos.painel.titulo(USUARIO_FICTICIO.nome),
      }),
    ).toBeInTheDocument();
  });
});

describe('login', () => {
  it('deve entrar e mostrar o painel; os campos têm rótulo e autocompletar certos', async () => {
    apiQueFunciona();
    const usuario = userEvent.setup({ delay: null });
    renderizar('/entrar');

    const email = await screen.findByLabelText(textos.entrar.email);
    const senha = screen.getByLabelText(textos.entrar.senha);
    expect(email).toHaveAttribute('autocomplete', 'username');
    expect(senha).toHaveAttribute('autocomplete', 'current-password');
    expect(senha).toHaveAttribute('type', 'password');

    await preencherEntrada(usuario);
    await usuario.click(screen.getByRole('button', { name: textos.entrar.enviar }));

    expect(
      await screen.findByRole('heading', { level: 1, name: `Olá, ${USUARIO_FICTICIO.nome}` }),
    ).toBeInTheDocument();
  });

  it('deve mostrar a MESMA mensagem para credencial errada, sem revelar se o e-mail existe, e limpar a senha', async () => {
    servidor.use(http.post(SIGNIN, () => erroDaApi(401, 'CREDENCIAIS_INVALIDAS')));
    const usuario = userEvent.setup({ delay: null });
    renderizar('/entrar');
    await screen.findByLabelText(textos.entrar.email);

    await preencherEntrada(usuario);
    await usuario.click(screen.getByRole('button', { name: textos.entrar.enviar }));

    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent(textos.entrar.credenciais);
    expect(alerta.textContent).not.toMatch(/não existe|não encontrad|cadastrad|desconhecid/i);
    expect(document.body.textContent).not.toContain('mensagem do servidor');
    expect(screen.getByLabelText(textos.entrar.senha)).toHaveValue('');
    expect(screen.getByLabelText(textos.entrar.email)).toHaveValue(EMAIL_FICTICIO);
  });

  it('deve dar a mesma mensagem para e-mail inexistente e para senha errada (o servidor responde igual)', async () => {
    servidor.use(http.post(SIGNIN, () => erroDaApi(401, 'CREDENCIAIS_INVALIDAS')));
    const usuario = userEvent.setup({ delay: null });
    renderizar('/entrar');
    await screen.findByLabelText(textos.entrar.email);

    const textosVistos: string[] = [];
    for (const email of ['existe@exemplo.invalid', 'nao-existe@exemplo.invalid']) {
      await usuario.clear(screen.getByLabelText(textos.entrar.email));
      await usuario.type(screen.getByLabelText(textos.entrar.email), email);
      await usuario.type(screen.getByLabelText(textos.entrar.senha), 'qualquer-senha-ficticia');
      await usuario.click(screen.getByRole('button', { name: textos.entrar.enviar }));
      await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
      textosVistos.push(screen.getByRole('alert').textContent ?? '');
    }

    expect(new Set(textosVistos).size).toBe(1);
  });

  it('deve mostrar quanto esperar no 429 usando o Retry-After', async () => {
    servidor.use(http.post(SIGNIN, () => erroDaApi(429, 'LIMITE_EXCEDIDO', { retryAfter: 42 })));
    const usuario = userEvent.setup({ delay: null });
    renderizar('/entrar');
    await screen.findByLabelText(textos.entrar.email);

    await preencherEntrada(usuario);
    await usuario.click(screen.getByRole('button', { name: textos.entrar.enviar }));

    expect(await screen.findByRole('alert')).toHaveTextContent(textos.erros.esperar(42));
  });

  it('deve mostrar quanto esperar no 503 usando o Retry-After', async () => {
    servidor.use(http.post(SIGNIN, () => erroDaApi(503, 'RECURSO_OCUPADO', { retryAfter: 3 })));
    const usuario = userEvent.setup({ delay: null });
    renderizar('/entrar');
    await screen.findByLabelText(textos.entrar.email);

    await preencherEntrada(usuario);
    await usuario.click(screen.getByRole('button', { name: textos.entrar.enviar }));

    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent(textos.erros.ocupado);
    expect(alerta).toHaveTextContent(textos.erros.esperar(3));
  });

  it('deve mostrar a mensagem de rede quando a conexão cai', async () => {
    servidor.use(http.post(SIGNIN, () => HttpResponse.error()));
    const usuario = userEvent.setup({ delay: null });
    renderizar('/entrar');
    await screen.findByLabelText(textos.entrar.email);

    await preencherEntrada(usuario);
    await usuario.click(screen.getByRole('button', { name: textos.entrar.enviar }));

    expect(await screen.findByRole('alert')).toHaveTextContent(textos.erros.deRede);
  });

  it('deve ligar o erro de campo (400) ao campo com aria-invalid e aria-describedby, com o texto de textos.ts', async () => {
    servidor.use(
      http.post(SIGNIN, () =>
        erroDaApi(400, 'VALIDACAO_FALHOU', {
          campos: [{ campo: 'email', mensagem: 'texto do servidor que não aparece' }],
        }),
      ),
    );
    const usuario = userEvent.setup({ delay: null });
    renderizar('/entrar');
    await screen.findByLabelText(textos.entrar.email);

    await usuario.click(screen.getByRole('button', { name: textos.entrar.enviar }));

    const email = await screen.findByLabelText(textos.entrar.email);
    await waitFor(() => expect(email).toHaveAttribute('aria-invalid', 'true'));
    expect(email).toHaveAccessibleDescription(textos.entrar.campos.email);
    await waitFor(() => expect(email).toHaveFocus()); // o foco vem de um efeito depois do erro
    expect(screen.getByLabelText(textos.entrar.senha)).not.toHaveAttribute('aria-invalid');
    expect(document.body.textContent).not.toContain('texto do servidor');
  });

  it('deve desabilitar o botão durante o envio e não enviar duas vezes', async () => {
    let chamadas = 0;
    servidor.use(
      http.post(SIGNIN, async () => {
        chamadas++;
        await esperar(80);
        return erroDaApi(401, 'CREDENCIAIS_INVALIDAS');
      }),
    );
    const usuario = userEvent.setup({ delay: null });
    renderizar('/entrar');
    await screen.findByLabelText(textos.entrar.email);
    await preencherEntrada(usuario);

    const botao = screen.getByRole('button', { name: textos.entrar.enviar });
    await usuario.dblClick(botao);

    expect(await screen.findByRole('button', { name: textos.entrar.enviando })).toBeDisabled();
    await screen.findByRole('alert');
    expect(chamadas).toBe(1);
  });

  it('deve não escrever e-mail, senha nem token no console durante o fluxo de login', async () => {
    const espioes = (['log', 'info', 'warn', 'error', 'debug'] as const).map((nivel) =>
      vi.spyOn(console, nivel).mockImplementation(() => undefined),
    );
    apiQueFunciona();
    const usuario = userEvent.setup({ delay: null });
    renderizar('/entrar');
    await screen.findByLabelText(textos.entrar.email);

    await preencherEntrada(usuario);
    await usuario.click(screen.getByRole('button', { name: textos.entrar.enviar }));
    await screen.findByRole('heading', { level: 1, name: /Olá/ });

    const tudo = espioes
      .flatMap((e) => e.mock.calls)
      .map((c) => JSON.stringify(c))
      .join('\n');
    expect(tudo).not.toContain(SENHA_FICTICIA);
    expect(tudo).not.toContain('ficticio-');
    expect(tudo).not.toContain(EMAIL_FICTICIO);
    for (const e of espioes) e.mockRestore();
  });
});

describe('sair', () => {
  async function logado() {
    const aba = criarAba();
    await aba.armazenamento.gravarSessao({
      refreshToken: TOKEN_DE_REFRESH(0),
      atualizandoDesde: null,
    });
    apiQueFunciona();
    renderizar('/', aba);
    await screen.findByRole('heading', { level: 1, name: /Olá/ });
    return aba;
  }

  it('deve chamar o logout, apagar a sessão e ir ao login sem aviso', async () => {
    const aba = await logado();
    const recebidos: string[] = [];
    servidor.use(
      http.post(LOGOUT, async ({ request }) => {
        recebidos.push(((await request.json()) as { refreshToken: string }).refreshToken);
        return new HttpResponse(null, { status: 204 });
      }),
    );

    await userEvent
      .setup({ delay: null })
      .click(screen.getByRole('button', { name: textos.painel.sair }));

    expect(
      await screen.findByRole('heading', { level: 1, name: textos.entrar.titulo }),
    ).toBeInTheDocument();
    expect(recebidos).toEqual([parDeTokens(2).refreshToken]);
    expect(await aba.armazenamento.lerSessao()).toBeNull();
    expect(screen.queryByText(textos.sessao.terminou)).not.toBeInTheDocument();
  });

  it('deve ir ao login e apagar a sessão mesmo com a rede caída', async () => {
    const aba = await logado();
    servidor.use(http.post(LOGOUT, () => HttpResponse.error()));

    await userEvent
      .setup({ delay: null })
      .click(screen.getByRole('button', { name: textos.painel.sair }));

    expect(
      await screen.findByRole('heading', { level: 1, name: textos.entrar.titulo }),
    ).toBeInTheDocument();
    expect(await aba.armazenamento.lerSessao()).toBeNull();
  });

  it('deve limpar o cache de dados do usuário ao sair', async () => {
    const aba = criarAba();
    await aba.armazenamento.gravarSessao({
      refreshToken: TOKEN_DE_REFRESH(0),
      atualizandoDesde: null,
    });
    apiQueFunciona();
    const { consultas } = renderizar('/', aba);
    await screen.findByRole('heading', { level: 1, name: /Olá/ });
    consultas.setQueryData(['dado-do-usuario'], { qualquer: 'coisa' });

    await userEvent
      .setup({ delay: null })
      .click(screen.getByRole('button', { name: textos.painel.sair }));
    await screen.findByRole('heading', { level: 1, name: textos.entrar.titulo });

    expect(consultas.getQueryData(['dado-do-usuario'])).toBeUndefined();
  });

  it('deve ir ao login com o aviso quando outra aba perde a sessão (BroadcastChannel)', async () => {
    const canal = 'canal-das-telas';
    const aba = criarAba({ canal });
    await aba.armazenamento.gravarSessao({
      refreshToken: TOKEN_DE_REFRESH(0),
      atualizandoDesde: null,
    });
    apiQueFunciona();
    renderizar('/', aba);
    await screen.findByRole('heading', { level: 1, name: /Olá/ });

    const outra = criarAba({ canal });
    await outra.gerente.perderSessao();

    expect(await screen.findByText(textos.sessao.terminou)).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: textos.entrar.titulo }),
    ).toBeInTheDocument();
  });

  it('deve ir ao login sem aviso quando outra aba sai (BroadcastChannel)', async () => {
    const canal = 'canal-das-telas-2';
    const aba = criarAba({ canal });
    await aba.armazenamento.gravarSessao({
      refreshToken: TOKEN_DE_REFRESH(0),
      atualizandoDesde: null,
    });
    apiQueFunciona();
    renderizar('/', aba);
    await screen.findByRole('heading', { level: 1, name: /Olá/ });

    const outra = criarAba({ canal });
    await outra.gerente.sair();

    expect(
      await screen.findByRole('heading', { level: 1, name: textos.entrar.titulo }),
    ).toBeInTheDocument();
    expect(screen.queryByText(textos.sessao.terminou)).not.toBeInTheDocument();
  });

  it('deve ir ao login com o aviso próprio e limpar o cache quando OUTRO aluno entra em outra aba (D245)', async () => {
    const canal = 'canal-das-telas-3';
    const aba = criarAba({ canal });
    await aba.armazenamento.gravarSessao({
      refreshToken: TOKEN_DE_REFRESH(0),
      atualizandoDesde: null,
    });
    apiQueFunciona();
    const { consultas } = renderizar('/', aba);
    await screen.findByRole('heading', { level: 1, name: /Olá/ });
    consultas.setQueryData(['dado-do-usuario'], { nome: 'dado em cache da conta A' });

    servidor.use(
      http.post(SIGNIN, () => HttpResponse.json(parDeTokens(5))),
      http.get(ME, ({ request }) =>
        HttpResponse.json(
          request.headers.get('Authorization')?.endsWith('-5')
            ? { ...USUARIO_FICTICIO, id: '22222222-2222-4222-8222-222222222222', nome: 'Aluno B' }
            : USUARIO_FICTICIO,
        ),
      ),
    );
    const outra = criarAba({ canal });
    await outra.gerente.entrar(EMAIL_FICTICIO, SENHA_FICTICIA);

    expect(await screen.findByText(textos.sessao.outraConta)).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: textos.entrar.titulo }),
    ).toBeInTheDocument();
    expect(screen.queryByText(textos.sessao.terminou)).not.toBeInTheDocument();
    expect(consultas.getQueryData(['dado-do-usuario'])).toBeUndefined();
    // o registro da sessão é o do B e continua lá
    expect((await aba.armazenamento.lerSessao())?.contaId).toBe(
      '22222222-2222-4222-8222-222222222222',
    );
  });
});

describe('cadastro', () => {
  async function preencherCadastro(usuario: ReturnType<typeof userEvent.setup>, aceitar = true) {
    await screen.findByText(textos.cadastro.aceite('v1-exemplo'));
    await usuario.type(screen.getByLabelText(textos.cadastro.nome), 'Aluna Fictícia');
    await usuario.type(screen.getByLabelText(textos.cadastro.email), EMAIL_FICTICIO);
    await usuario.type(screen.getByLabelText(textos.cadastro.dataNascimento), '2008-05-10');
    await usuario.type(screen.getByLabelText(textos.cadastro.senha), SENHA_FICTICIA);
    if (aceitar) await usuario.click(screen.getByLabelText(textos.cadastro.aceite('v1-exemplo')));
  }

  it('deve mostrar os termos vigentes e os campos com rótulo e autocompletar certos', async () => {
    renderizar('/cadastro');

    expect(await screen.findByText(textos.cadastro.aceite('v1-exemplo'))).toBeInTheDocument();
    expect(screen.getByRole('link', { name: textos.cadastro.termosLink })).toHaveAttribute(
      'href',
      'https://exemplo.invalid/termos',
    );
    expect(screen.getByLabelText(textos.cadastro.nome)).toHaveAttribute('autocomplete', 'name');
    expect(screen.getByLabelText(textos.cadastro.email)).toHaveAttribute(
      'autocomplete',
      'username',
    );
    expect(screen.getByLabelText(textos.cadastro.senha)).toHaveAttribute(
      'autocomplete',
      'new-password',
    );
    expect(screen.getByLabelText(textos.cadastro.senha)).toHaveAttribute('type', 'password');
  });

  it('deve enviar os campos exatos do contrato com a versão dos termos exibida e ir ao login', async () => {
    let corpo: unknown;
    servidor.use(
      http.post(REGISTRO, async ({ request }) => {
        corpo = await request.json();
        return HttpResponse.json(USUARIO_FICTICIO, { status: 201 });
      }),
    );
    const usuario = userEvent.setup({ delay: null });
    renderizar('/cadastro');
    await preencherCadastro(usuario);

    await usuario.click(screen.getByRole('button', { name: textos.cadastro.enviar }));

    expect(await screen.findByText(textos.entrar.cadastroConcluido)).toBeInTheDocument();
    expect(corpo).toEqual({
      nome: 'Aluna Fictícia',
      email: EMAIL_FICTICIO,
      dataNascimento: '2008-05-10',
      senha: SENHA_FICTICIA,
      aceiteTermosVersao: 'v1-exemplo',
    });
  });

  it('não deve enviar nada sem o aceite dos termos e deve apontar o campo', async () => {
    let chamadas = 0;
    servidor.use(
      http.post(REGISTRO, () => {
        chamadas++;
        return HttpResponse.json(USUARIO_FICTICIO, { status: 201 });
      }),
    );
    const usuario = userEvent.setup({ delay: null });
    renderizar('/cadastro');
    await preencherCadastro(usuario, false);

    await usuario.click(screen.getByRole('button', { name: textos.cadastro.enviar }));

    const aceite = screen.getByLabelText(textos.cadastro.aceite('v1-exemplo'));
    await waitFor(() => expect(aceite).toHaveAttribute('aria-invalid', 'true'));
    expect(aceite).toHaveAccessibleDescription(textos.cadastro.aceiteObrigatorio);
    expect(chamadas).toBe(0);
  });

  it('deve mostrar erro por campo no 400, ligado ao campo, com o texto de textos.ts e não o do servidor', async () => {
    servidor.use(
      http.post(REGISTRO, () =>
        erroDaApi(400, 'VALIDACAO_FALHOU', {
          campos: [
            { campo: 'senha', mensagem: 'a senha é curta (mensagem do servidor)' },
            { campo: 'dataNascimento', mensagem: 'data ruim (mensagem do servidor)' },
          ],
        }),
      ),
    );
    const usuario = userEvent.setup({ delay: null });
    renderizar('/cadastro');
    await preencherCadastro(usuario);

    await usuario.click(screen.getByRole('button', { name: textos.cadastro.enviar }));

    const data = await screen.findByLabelText(textos.cadastro.dataNascimento);
    await waitFor(() => expect(data).toHaveAttribute('aria-invalid', 'true'));
    expect(data).toHaveAccessibleDescription(
      new RegExp((textos.cadastro.campos.dataNascimento ?? '').slice(0, 20)),
    );
    expect(screen.getByLabelText(textos.cadastro.senha)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText(textos.cadastro.nome)).not.toHaveAttribute('aria-invalid');
    expect(screen.getByRole('alert')).toHaveTextContent(textos.cadastro.erroNoFormulario);
    expect(document.body.textContent).not.toContain('mensagem do servidor');
    expect(screen.getByLabelText(textos.cadastro.senha)).toHaveValue('');
  });

  it('deve mostrar no campo de e-mail que ele já está em uso (409)', async () => {
    servidor.use(http.post(REGISTRO, () => erroDaApi(409, 'EMAIL_DUPLICADO')));
    const usuario = userEvent.setup({ delay: null });
    renderizar('/cadastro');
    await preencherCadastro(usuario);

    await usuario.click(screen.getByRole('button', { name: textos.cadastro.enviar }));

    const email = screen.getByLabelText(textos.cadastro.email);
    await waitFor(() => expect(email).toHaveAttribute('aria-invalid', 'true'));
    expect(email).toHaveAccessibleDescription(new RegExp(textos.cadastro.emailJaUsado));
  });

  it('deve mostrar quanto esperar no 429 e no 503, e a mensagem de rede', async () => {
    const casos: Array<[Response, string]> = [
      [erroDaApi(429, 'LIMITE_EXCEDIDO', { retryAfter: 17 }), textos.erros.esperar(17)],
      [erroDaApi(503, 'RECURSO_OCUPADO', { retryAfter: 4 }), textos.erros.esperar(4)],
      [HttpResponse.error(), textos.erros.deRede],
    ];
    for (const [resposta, esperado] of casos) {
      servidor.use(http.post(REGISTRO, () => resposta.clone()));
      const usuario = userEvent.setup({ delay: null });
      const { unmount } = renderizar('/cadastro');
      await preencherCadastro(usuario);

      await usuario.click(screen.getByRole('button', { name: textos.cadastro.enviar }));

      expect(await screen.findByRole('alert')).toHaveTextContent(esperado);
      unmount();
    }
  });

  it('deve desabilitar o botão durante o envio e não enviar duas vezes', async () => {
    let chamadas = 0;
    servidor.use(
      http.post(REGISTRO, async () => {
        chamadas++;
        await esperar(80);
        return HttpResponse.json(USUARIO_FICTICIO, { status: 201 });
      }),
    );
    const usuario = userEvent.setup({ delay: null });
    renderizar('/cadastro');
    await preencherCadastro(usuario);

    await usuario.dblClick(screen.getByRole('button', { name: textos.cadastro.enviar }));

    await screen.findByText(textos.entrar.cadastroConcluido);
    expect(chamadas).toBe(1);
  });

  it('deve oferecer tentar de novo quando os termos não carregam e só liberar o envio depois', async () => {
    let chamadas = 0;
    servidor.use(
      http.get(TERMOS, () => {
        chamadas++;
        return chamadas === 1
          ? erroDaApi(500, 'ERRO_INTERNO')
          : HttpResponse.json(TERMOS_FICTICIOS);
      }),
    );
    renderizar('/cadastro', criarAba(), false);

    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent(textos.erros.porCodigo.ERRO_INTERNO ?? '');
    expect(screen.getByRole('button', { name: textos.cadastro.enviar })).toBeDisabled();

    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: textos.cadastro.termosTentarDeNovo }));

    expect(await screen.findByText(textos.cadastro.aceite('v1-exemplo'))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: textos.cadastro.enviar })).toBeEnabled();
  });
});

describe('acessibilidade básica', () => {
  it('deve ter landmarks, um único h1 por página e campos com nome acessível no login', async () => {
    renderizar('/entrar');

    expect(
      await screen.findByRole('heading', { level: 1, name: textos.entrar.titulo }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: textos.entrar.email })).toBeInTheDocument();
    expect(screen.getByLabelText(textos.entrar.senha)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: textos.entrar.enviar })).toBeInTheDocument();
  });
});
