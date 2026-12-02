package br.simulado.etec.shared.exception;

import static org.hamcrest.Matchers.equalTo;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Clock;

import org.junit.jupiter.api.Test;
import org.springframework.dao.CannotAcquireLockException;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * O caso do 503 do D197 (aprovado): o índice recusa o POST e a vencedora já não está aberta quando o serviço a relê, então ele pede
 * para repetir com a MESMA exceção que a trava estourada ({@code CannotAcquireLockException}, que o TentativaServiceTest prova que o
 * serviço lança). Aqui o tratador único (D176) a transforma na resposta: 503, o código RECURSO_OCUPADO e {@code Retry-After: 5}.
 */
class InicioOcupadoDaTentativaWebTest {

	/** Um controller de mentira que lança a exceção do serviço, para a resposta passar pelo MVC e pelo tratador de verdade. */
	@RestController
	static class Provocador {

		@PostMapping("/provocar")
		void provocar() {
			throw new CannotAcquireLockException("Tentativa concorrente encerrada durante o início.");
		}

	}

	private final MockMvc mvc = MockMvcBuilders.standaloneSetup(new Provocador())
			.setControllerAdvice(new GlobalExceptionHandler(Clock.systemUTC())).build();

	@Test
	void deve_responder_503_recurso_ocupado_com_retry_after_de_5_segundos() throws Exception {
		mvc.perform(post("/provocar")).andExpect(status().isServiceUnavailable())
				.andExpect(header().string("Retry-After", "5"))
				.andExpect(jsonPath("$.codigo", equalTo("RECURSO_OCUPADO")))
				.andExpect(jsonPath("$.status", equalTo(503)))
				.andExpect(jsonPath("$.mensagem", equalTo(GlobalExceptionHandler.MENSAGEM_RECURSO_OCUPADO)))
				.andExpect(jsonPath("$.detalhes").doesNotExist());
	}

}
