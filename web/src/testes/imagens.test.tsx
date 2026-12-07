import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ImagemDaQuestao } from '../questao/ImagemDaQuestao';
import {
  criarCarregadorDeImagens,
  ehUrlDeImagemValida,
  type ImagemCarregavel,
} from '../questao/imagens';
import { useImagensDaProva } from '../questao/useImagensDaProva';
import { textos } from '../textos';

// Imagens da questão (D251). O jsdom não carrega imagens: a Image é trocada por uma classe que o teste controla.

class ImagemFalsa implements ImagemCarregavel {
  onload: ((evento: unknown) => void) | null = null;
  onerror: ((evento: unknown) => void) | null = null;
  referrerPolicy = '';
  decoding = '';
  src = '';
  carregar() {
    this.onload?.({});
  }
  falhar() {
    this.onerror?.({});
  }
}

function fabrica() {
  const criadas: ImagemFalsa[] = [];
  return {
    criadas,
    criarImagem: () => {
      const imagem = new ImagemFalsa();
      criadas.push(imagem);
      return imagem;
    },
  };
}

const A = 'https://exemplo.invalid/a.png';
const B = 'https://exemplo.invalid/b.png';
const C = 'https://exemplo.invalid/c.png';

describe('validação da URL da imagem', () => {
  it.each([
    ['https://exemplo.invalid/a.png', true],
    ['https://exemplo.invalid:8443/a.png?x=1', true],
    ['http://exemplo.invalid/a.png', false],
    ['http://localhost/a.png', false],
    ['https://usuario@exemplo.invalid/a.png', false],
    ['https://usuario:senha@exemplo.invalid/a.png', false],
    ['javascript:alert(1)', false],
    ['data:image/png;base64,AAAA', false],
    ['//exemplo.invalid/a.png', false],
    ['ftp://exemplo.invalid/a.png', false],
    ['/relativa/a.png', false],
    ['não é uma url', false],
    ['', false],
  ])('deve julgar %s como %s', (url, valida) => {
    expect(ehUrlDeImagemValida(url)).toBe(valida);
  });
});

describe('carregador de imagens', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('deve ir de carregando a ok, com os atributos de privacidade e de decodificação', () => {
    const { criadas, criarImagem } = fabrica();
    const carregador = criarCarregadorDeImagens({ criarImagem });

    carregador.carregar(A);

    expect(carregador.estadoDe(A)).toEqual({ tipo: 'carregando' });
    expect(criadas).toHaveLength(1);
    expect(criadas[0]?.src).toBe(A);
    expect(criadas[0]?.referrerPolicy).toBe('no-referrer');
    expect(criadas[0]?.decoding).toBe('async');
    criadas[0]?.carregar();
    expect(carregador.estadoDe(A)).toEqual({ tipo: 'ok' });
  });

  it.each([
    'http://exemplo.invalid/a.png',
    'https://usuario:senha@exemplo.invalid/a.png',
    'javascript:alert(1)',
    'data:image/png;base64,AAAA',
    'não é uma url',
  ])('deve marcar %s como inválida e NUNCA criar a imagem', (url) => {
    const { criadas, criarImagem } = fabrica();
    const carregador = criarCarregadorDeImagens({ criarImagem });

    carregador.carregar(url);

    expect(carregador.estadoDe(url)).toEqual({ tipo: 'invalida' });
    expect(criadas).toHaveLength(0);
  });

  it('deve carregar cada URL uma vez só', () => {
    const { criadas, criarImagem } = fabrica();
    const carregador = criarCarregadorDeImagens({ criarImagem });

    carregador.carregar(A);
    carregador.carregar(A);

    expect(criadas).toHaveLength(1);
  });

  it('deve ir a falhou quando a imagem dá erro, e deixar tentar de novo', () => {
    const { criadas, criarImagem } = fabrica();
    const carregador = criarCarregadorDeImagens({ criarImagem });
    carregador.carregar(A);

    criadas[0]?.falhar();

    expect(carregador.estadoDe(A)).toEqual({
      tipo: 'falhou',
      tentativasFeitas: 0,
      podeTentarDeNovo: true,
    });
  });

  it('deve permitir "tentar de novo" só 3 vezes, com espera crescente (1 s, 2 s, 4 s) e ficando "carregando" na espera', () => {
    const { criadas, criarImagem } = fabrica();
    const carregador = criarCarregadorDeImagens({ criarImagem });
    carregador.carregar(A);
    criadas[0]?.falhar();

    const esperas = [1000, 2000, 4000];
    esperas.forEach((espera, n) => {
      carregador.tentarDeNovo(A);
      expect(carregador.estadoDe(A)).toEqual({ tipo: 'carregando' });
      expect(criadas).toHaveLength(n + 1); // ainda não recriou: está esperando
      vi.advanceTimersByTime(espera - 1);
      expect(criadas).toHaveLength(n + 1);
      vi.advanceTimersByTime(1);
      expect(criadas).toHaveLength(n + 2); // recriou depois da espera
      criadas[n + 1]?.falhar();
    });

    expect(carregador.estadoDe(A)).toEqual({
      tipo: 'falhou',
      tentativasFeitas: 3,
      podeTentarDeNovo: false,
    });
    carregador.tentarDeNovo(A); // a quarta não existe
    vi.advanceTimersByTime(60_000);
    expect(criadas).toHaveLength(4);
    expect(carregador.estadoDe(A).tipo).toBe('falhou');
  });

  it('deve carregar com sucesso numa nova tentativa', () => {
    const { criadas, criarImagem } = fabrica();
    const carregador = criarCarregadorDeImagens({ criarImagem });
    carregador.carregar(A);
    criadas[0]?.falhar();

    carregador.tentarDeNovo(A);
    vi.advanceTimersByTime(1000);
    criadas[1]?.carregar();

    expect(carregador.estadoDe(A)).toEqual({ tipo: 'ok' });
  });

  it('deve ignorar "tentar de novo" quando a imagem não falhou', () => {
    const { criadas, criarImagem } = fabrica();
    const carregador = criarCarregadorDeImagens({ criarImagem });
    carregador.carregar(A);

    carregador.tentarDeNovo(A);
    vi.advanceTimersByTime(10_000);

    expect(criadas).toHaveLength(1);
  });

  it('deve carregar no máximo 3 imagens ao mesmo tempo e liberar a fila conforme terminam', () => {
    const { criadas, criarImagem } = fabrica();
    const carregador = criarCarregadorDeImagens({ criarImagem });
    const urls = Array.from({ length: 7 }, (_, n) => `https://exemplo.invalid/${n}.png`);

    for (const url of urls) carregador.carregar(url);
    expect(criadas).toHaveLength(3);
    expect(urls.map((url) => carregador.estadoDe(url).tipo).every((t) => t === 'carregando')).toBe(
      true,
    );

    criadas[0]?.carregar();
    expect(criadas).toHaveLength(4);
    criadas[1]?.falhar();
    expect(criadas).toHaveLength(5);
    criadas[2]?.carregar();
    criadas[3]?.carregar();
    criadas[4]?.carregar();
    expect(criadas).toHaveLength(7);
    // nunca mais de 3 sem resposta ao mesmo tempo
    expect(criadas.filter((imagem) => imagem.onload !== null)).toHaveLength(2);
  });

  it('deve ignorar o que chega depois de descartar (a tela saiu)', () => {
    const { criadas, criarImagem } = fabrica();
    const carregador = criarCarregadorDeImagens({ criarImagem });
    carregador.carregar(A);
    criadas[0]?.falhar();
    carregador.tentarDeNovo(A);
    carregador.carregar(B);

    carregador.descartar();
    vi.advanceTimersByTime(60_000);
    criadas[1]?.carregar();

    expect(criadas).toHaveLength(2); // nem a nova tentativa agendada nem nada depois
    expect(carregador.estadoDe(B)).toEqual({ tipo: 'carregando' }); // sem registro: volta ao padrão
  });

  it('deve avisar os ouvintes a cada mudança', () => {
    const { criadas, criarImagem } = fabrica();
    const carregador = criarCarregadorDeImagens({ criarImagem });
    const ouvinte = vi.fn();
    const parar = carregador.assinar(ouvinte);

    carregador.carregar(A);
    const antes = carregador.obterVersao();
    criadas[0]?.carregar();

    expect(carregador.obterVersao()).toBeGreaterThan(antes);
    expect(ouvinte).toHaveBeenCalled();
    parar();
  });
});

describe('componente da imagem da questão', () => {
  it('não deve renderizar nada quando a questão não tem imagem', () => {
    const { container } = render(
      <ImagemDaQuestao
        numero={1}
        url={null}
        estado={{ tipo: 'carregando' }}
        aoTentarDeNovo={() => undefined}
      />,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it('deve avisar que está carregando (região de status)', () => {
    render(
      <ImagemDaQuestao
        numero={1}
        url={A}
        estado={{ tipo: 'carregando' }}
        aoTentarDeNovo={() => undefined}
      />,
    );

    expect(screen.getByRole('status')).toHaveTextContent(textos.questao.imagem.carregando);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('deve mostrar a imagem com rótulo genérico, aviso visível, sem alt vazio e com os atributos de privacidade', () => {
    render(
      <ImagemDaQuestao
        numero={3}
        url={A}
        estado={{ tipo: 'ok' }}
        aoTentarDeNovo={() => undefined}
      />,
    );

    const imagem = screen.getByRole('img', { name: textos.questao.imagem.semDescricao(3) });
    expect(imagem).toHaveAttribute('src', A);
    expect(imagem).toHaveAttribute('aria-label', 'Imagem da questão 3; sem descrição disponível');
    expect(imagem.getAttribute('alt')).not.toBe('');
    expect(imagem.getAttribute('alt')).toBe(imagem.getAttribute('aria-label'));
    expect(imagem).toHaveAttribute('referrerpolicy', 'no-referrer');
    expect(imagem).toHaveAttribute('decoding', 'async');
    expect(imagem).not.toHaveAttribute('crossorigin');
    expect(screen.getByText(textos.questao.imagem.aviso)).toBeVisible();
  });

  it('deve oferecer "Tentar de novo" quando falha, sem bloquear a questão', async () => {
    const tentar = vi.fn();
    render(
      <ImagemDaQuestao
        numero={1}
        url={A}
        estado={{ tipo: 'falhou', tentativasFeitas: 0, podeTentarDeNovo: true }}
        aoTentarDeNovo={tentar}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent(textos.questao.imagem.falhou);
    expect(screen.getByRole('alert')).toHaveTextContent('Você ainda pode responder a questão');
    await userEvent
      .setup({ delay: null })
      .click(screen.getByRole('button', { name: textos.questao.imagem.tentarDeNovo }));

    expect(tentar).toHaveBeenCalledTimes(1);
  });

  it('deve desistir sem botão depois das tentativas', () => {
    render(
      <ImagemDaQuestao
        numero={1}
        url={A}
        estado={{ tipo: 'falhou', tentativasFeitas: 3, podeTentarDeNovo: false }}
        aoTentarDeNovo={() => undefined}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent(textos.questao.imagem.desistiu);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('deve avisar quando a URL é inválida, sem criar <img>', () => {
    render(
      <ImagemDaQuestao
        numero={1}
        url="javascript:alert(1)"
        estado={{ tipo: 'invalida' }}
        aoTentarDeNovo={() => undefined}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent(textos.questao.imagem.invalida);
    expect(document.querySelector('img')).toBeNull();
  });
});

describe('hook useImagensDaProva', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function Cena({
    urls,
    criarImagem,
  }: {
    urls: (string | null)[];
    criarImagem: () => ImagemCarregavel;
  }) {
    const { estadoDe, tentarDeNovo } = useImagensDaProva(urls, { criarImagem });
    return (
      <ol>
        {urls.map((url, n) => (
          <li key={n}>
            <p>{`Enunciado ${n + 1}`}</p>
            {url !== null && (
              <ImagemDaQuestao
                numero={n + 1}
                url={url}
                estado={estadoDe(url)}
                aoTentarDeNovo={() => tentarDeNovo(url)}
              />
            )}
          </li>
        ))}
      </ol>
    );
  }

  it('NÃO deve bloquear a questão: o texto aparece na hora, a sem imagem não espera, e cada imagem vale por si', () => {
    const { criadas, criarImagem } = fabrica();
    render(<Cena urls={[A, null, B]} criarImagem={criarImagem} />);

    // Nenhuma imagem chegou ainda e todas as questões já estão à mostra.
    expect(screen.getByText('Enunciado 1')).toBeVisible();
    expect(screen.getByText('Enunciado 2')).toBeVisible();
    expect(screen.getByText('Enunciado 3')).toBeVisible();
    expect(screen.getAllByRole('status')).toHaveLength(2);
    expect(criadas).toHaveLength(2);

    // A imagem B chega antes da A: aparece sem esperar pela A.
    act(() => criadas[1]?.carregar());

    expect(screen.getByRole('img', { name: textos.questao.imagem.semDescricao(3) })).toBeVisible();
    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(screen.queryByRole('img', { name: textos.questao.imagem.semDescricao(1) })).toBeNull();
  });

  it('deve pré-carregar no máximo 3 por vez numa prova com várias imagens', () => {
    const { criadas, criarImagem } = fabrica();
    render(
      <Cena
        urls={[A, B, C, 'https://exemplo.invalid/d.png', 'https://exemplo.invalid/e.png']}
        criarImagem={criarImagem}
      />,
    );

    expect(criadas).toHaveLength(3);
    act(() => criadas[0]?.carregar());
    expect(criadas).toHaveLength(4);
  });

  it('deve tentar de novo pela tela, com a espera, e mostrar a imagem quando chega', () => {
    const { criadas, criarImagem } = fabrica();
    render(<Cena urls={[A]} criarImagem={criarImagem} />);
    act(() => criadas[0]?.falhar());

    // Relógio falso: o clique é síncrono (o userEvent espera por temporizadores que o relógio falso não dispara).
    fireEvent.click(screen.getByRole('button', { name: textos.questao.imagem.tentarDeNovo }));
    expect(screen.getByRole('status')).toHaveTextContent(textos.questao.imagem.carregando);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    act(() => criadas[1]?.carregar());

    expect(screen.getByRole('img', { name: textos.questao.imagem.semDescricao(1) })).toBeVisible();
  });

  it('deve carregar também sob o StrictMode (efeito duas vezes)', () => {
    const { criadas, criarImagem } = fabrica();
    render(
      <StrictMode>
        <Cena urls={[A]} criarImagem={criarImagem} />
      </StrictMode>,
    );

    expect(criadas.length).toBeGreaterThanOrEqual(1);
    act(() => criadas[criadas.length - 1]?.carregar());
    expect(screen.getByRole('img', { name: textos.questao.imagem.semDescricao(1) })).toBeVisible();
  });

  it('deve mostrar "inválida" sem criar imagem para URL insegura', () => {
    const { criadas, criarImagem } = fabrica();
    render(<Cena urls={['http://exemplo.invalid/a.png']} criarImagem={criarImagem} />);

    expect(screen.getByRole('alert')).toHaveTextContent(textos.questao.imagem.invalida);
    expect(criadas).toHaveLength(0);
  });
});
