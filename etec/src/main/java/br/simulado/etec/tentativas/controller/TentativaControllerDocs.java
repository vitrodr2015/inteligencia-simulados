package br.simulado.etec.tentativas.controller;

import java.util.UUID;

import org.springframework.http.ResponseEntity;

import br.simulado.etec.shared.exception.ErrorResponse;
import br.simulado.etec.shared.security.UsuarioAutenticado;
import br.simulado.etec.tentativas.dto.TentativaRequest;
import br.simulado.etec.tentativas.dto.TentativaResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;

/** Documentação OpenAPI da tentativa. O 401, o 500 e o 503 não são repetidos por rota. */
@Tag(name = "Tentativas", description = "Tentativas do próprio aluno (só STUDENT; o ADMIN recebe 403).")
public interface TentativaControllerDocs {

	@Operation(summary = "Inicia uma tentativa (só STUDENT)",
			description = "Fixa a versão publicada de cada questão e define o prazo no servidor. A resposta é a tentativa completa, igual à do GET. Mudança posterior na prova não altera a tentativa. Se a tentativa aberta dessa prova já venceu, ela é expirada e uma nova é criada. Datas, status e nota enviados no corpo são ignorados.")
	@ApiResponse(responseCode = "201", description = "Tentativa iniciada. O Location aponta para ela.",
			content = @Content(schema = @Schema(implementation = TentativaResponse.class)))
	@ApiResponse(responseCode = "400", description = "Corpo inválido ou ilegível, ou prova inexistente ou não publicada (VALIDACAO_FALHOU em campos[provaId], a mesma resposta para as duas).",
			content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
	@ApiResponse(responseCode = "403", description = "ENTITLEMENT_NEGADO: o recurso não está no plano.",
			content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
	@ApiResponse(responseCode = "409", description = "TENTATIVA_EM_ANDAMENTO: já há uma tentativa em andamento nessa prova (detalhes.tentativaId).",
			content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
	ResponseEntity<TentativaResponse> iniciar(TentativaRequest dados, @Parameter(hidden = true) UsuarioAutenticado quem);

	@Operation(summary = "Lê uma tentativa do próprio aluno (só STUDENT)",
			description = "Questões do início, sem gabarito nem explicação. Se o prazo (mais a tolerância) já passou, a tentativa é expirada e gravada antes da resposta. A tentativa de outro aluno responde como a inexistente.")
	@ApiResponse(responseCode = "200", description = "A tentativa.",
			content = @Content(schema = @Schema(implementation = TentativaResponse.class)))
	@ApiResponse(responseCode = "400", description = "Id malformado.",
			content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
	@ApiResponse(responseCode = "404", description = "TENTATIVA_NAO_ENCONTRADA.",
			content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
	ResponseEntity<TentativaResponse> buscar(@Parameter(description = "Id público da tentativa (UUID).") UUID id,
			@Parameter(hidden = true) UsuarioAutenticado quem);

}
