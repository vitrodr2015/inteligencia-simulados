package br.simulado.etec.tentativas.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.InOrder;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.transaction.PlatformTransactionManager;

import br.simulado.etec.shared.exception.AcessoNegadoException;
import br.simulado.etec.shared.security.UsuarioAutenticado;
import br.simulado.etec.tentativas.model.Tentativa;
import br.simulado.etec.tentativas.repository.ContagemDaTentativa;
import br.simulado.etec.tentativas.repository.TentativaQuestaoRepository;
import br.simulado.etec.tentativas.repository.TentativaRepository;
import br.simulado.etec.usuarios.model.Papel;
import br.simulado.etec.usuarios.model.Usuario;
import br.simulado.etec.usuarios.service.UsuarioService;

/**
 * O que o histórico decide sozinho, com repositórios de mentira (D216 a D219): a ordem (expirar as DELE e só depois ler), uma só consulta
 * agrupada para a página inteira, a página vazia e o usuário que não existe. O dono na consulta, a ordem e os filtros de verdade
 * são provados no MySQL real, nos testes de integração.
 */
class HistoricoDeTentativasTest {

	private static final long USUARIO = 7L;

	private final TentativaRepository tentativas = mock(TentativaRepository.class);

	private final TentativaQuestaoRepository snapshot = mock(TentativaQuestaoRepository.class);

	private final ExpiracaoDeTentativas expiracao = mock(ExpiracaoDeTentativas.class);

	private final UsuarioService usuarios = mock(UsuarioService.class);

	private final UsuarioAutenticado quem = new UsuarioAutenticado(UUID.randomUUID(), Papel.STUDENT);

	private final Pageable pagina = PageRequest.of(0, 20);

	private HistoricoDeTentativas historico;

	@BeforeEach
	void preparar() {
		historico = new HistoricoDeTentativas(tentativas, snapshot, expiracao, usuarios, mock(PlatformTransactionManager.class));
		Usuario usuario = mock(Usuario.class);
		when(usuario.getId()).thenReturn(USUARIO);
		when(usuarios.buscarAtivoPorPublicId(quem.id())).thenReturn(Optional.of(usuario));
	}

	private static Tentativa comId(long id) {
		Tentativa tentativa = mock(Tentativa.class);
		when(tentativa.getId()).thenReturn(id);
		return tentativa;
	}

	private void paginaCom(Tentativa... itens) {
		Page<Tentativa> lida = new PageImpl<>(List.of(itens), pagina, itens.length);
		when(tentativas.findAll(org.mockito.ArgumentMatchers.<Specification<Tentativa>>any(), eq(pagina))).thenReturn(lida);
	}

	@Test
	void deve_expirar_as_vencidas_do_proprio_usuario_e_so_depois_ler_a_pagina() {
		paginaCom(comId(1));

		historico.listar(quem, null, null, pagina);

		InOrder ordem = inOrder(expiracao, tentativas);
		ordem.verify(expiracao).expirarVencidasDoUsuario(USUARIO);
		ordem.verify(tentativas).findAll(org.mockito.ArgumentMatchers.<Specification<Tentativa>>any(), eq(pagina));
	}

	@Test
	void deve_nunca_chamar_a_varredura_global_ao_listar() {
		paginaCom(comId(1));

		historico.listar(quem, null, null, pagina);

		verify(expiracao, never()).expirarVencidas();
		verify(expiracao, never()).expirarUma(any(Long.class), any());
	}

	@Test
	void deve_contar_a_pagina_inteira_numa_consulta_so_e_juntar_total_e_acertos_por_tentativa() {
		paginaCom(comId(10), comId(11), comId(12));
		when(snapshot.contarDasTentativas(List.of(10L, 11L, 12L))).thenReturn(List.of(new ContagemDaTentativa(12L, 5, 2),
				new ContagemDaTentativa(10L, 3, 0), new ContagemDaTentativa(11L, 4, 4)));

		Page<ResumoNoHistorico> lida = historico.listar(quem, null, null, pagina);

		verify(snapshot, times(1)).contarDasTentativas(List.of(10L, 11L, 12L));
		verify(snapshot, never()).countByTentativa(any());
		assertThat(lida.getContent()).extracting(ResumoNoHistorico::total).containsExactly(3L, 4L, 5L);
		assertThat(lida.getContent()).extracting(ResumoNoHistorico::acertos).containsExactly(0L, 4L, 2L);
	}

	@Test
	void deve_nao_consultar_contagens_quando_a_pagina_vem_vazia() {
		paginaCom();

		Page<ResumoNoHistorico> lida = historico.listar(quem, null, null, pagina);

		assertThat(lida.getContent()).isEmpty();
		verify(snapshot, never()).contarDasTentativas(any());
	}

	@Test
	void deve_dar_zero_a_tentativa_sem_linha_de_contagem_em_vez_de_quebrar() {
		paginaCom(comId(1));
		when(snapshot.contarDasTentativas(List.of(1L))).thenReturn(List.of());

		Page<ResumoNoHistorico> lida = historico.listar(quem, null, null, pagina);

		assertThat(lida.getContent()).singleElement().satisfies(resumo -> {
			assertThat(resumo.total()).isZero();
			assertThat(resumo.acertos()).isZero();
		});
	}

	@Test
	void deve_dar_acesso_negado_sem_expirar_nem_ler_nada_quando_o_usuario_nao_existe_mais() {
		when(usuarios.buscarAtivoPorPublicId(quem.id())).thenReturn(Optional.empty());

		assertThatThrownBy(() -> historico.listar(quem, null, null, pagina)).isInstanceOf(AcessoNegadoException.class);

		verify(expiracao, never()).expirarVencidasDoUsuario(any(Long.class));
		verify(tentativas, never()).findAll(org.mockito.ArgumentMatchers.<Specification<Tentativa>>any(), any(Pageable.class));
	}

}
