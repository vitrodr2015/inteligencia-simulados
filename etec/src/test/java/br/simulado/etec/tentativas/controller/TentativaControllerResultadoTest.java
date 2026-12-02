package br.simulado.etec.tentativas.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;

import br.simulado.etec.shared.security.UsuarioAutenticado;
import br.simulado.etec.tentativas.dto.ResultadoResponse;
import br.simulado.etec.tentativas.service.HistoricoDeTentativas;
import br.simulado.etec.tentativas.service.Pontuacao;
import br.simulado.etec.tentativas.service.ResultadoDaTentativa;
import br.simulado.etec.tentativas.service.TentativaService;
import br.simulado.etec.usuarios.model.Papel;

/**
 * O cabeçalho do resultado, SÓ do nosso código (D209). O teste de integração não prova isso: o Spring Security já acrescenta
 * {@code Cache-Control: no-store} a toda resposta autenticada, então ele passaria mesmo sem o cabeçalho do controller. Aqui o
 * controller roda sem a cadeia de filtros.
 */
class TentativaControllerResultadoTest {

	private final TentativaService servico = mock(TentativaService.class);

	private final TentativaController controlador = new TentativaController(servico, mock(HistoricoDeTentativas.class));

	@Test
	void deve_mandar_o_resultado_com_cache_control_no_store_pelo_proprio_controller() {
		UsuarioAutenticado quem = new UsuarioAutenticado(UUID.randomUUID(), Papel.STUDENT);
		UUID id = UUID.randomUUID();
		when(servico.resultado(quem, id)).thenReturn(new ResultadoDaTentativa(0, new Pontuacao(0, 0, 0, 0, 0), List.of()));

		ResponseEntity<ResultadoResponse> resposta = controlador.resultado(id, quem);

		assertThat(resposta.getHeaders().getFirst(HttpHeaders.CACHE_CONTROL)).isEqualTo("no-store");
	}

}
