package br.simulado.etec.tentativas.controller;

import java.util.UUID;

import org.springframework.http.ResponseEntity;

import br.simulado.etec.shared.exception.ErrorResponse;
import br.simulado.etec.shared.paginacao.PaginaResponse;
import br.simulado.etec.shared.security.UsuarioAutenticado;
import br.simulado.etec.tentativas.dto.RespostaDaTentativaResponse;
import br.simulado.etec.tentativas.dto.RespostaRequest;
import br.simulado.etec.tentativas.dto.ResultadoResponse;
import br.simulado.etec.tentativas.dto.TentativaFinalizadaResponse;
import br.simulado.etec.tentativas.dto.TentativaResumoResponse;
import br.simulado.etec.tentativas.dto.TentativaRequest;
import br.simulado.etec.tentativas.dto.TentativaResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.enums.ParameterIn;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;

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

	@Operation(summary = "Lista o histórico de tentativas do próprio aluno (só STUDENT)",
			description = "Lista paginada, da mais recente para a mais antiga (empate pelo id interno, crescente), só das tentativas do próprio aluno: nenhuma de outro aluno aparece, nem nos totais. Cada item é um resumo, sem questões, gabarito nem explicação. Antes de listar, as tentativas vencidas DO PRÓPRIO aluno são expiradas e gravadas (nunca as de outros). A que um pedido em andamento segura nesse instante não é esperada: aparece como EM_ANDAMENTO nesta resposta. Em andamento, finalizadaEm, acertos e nota vêm nulos. Página além do fim devolve 200 com a lista vazia.")
	@Parameter(name = "sort", in = ParameterIn.QUERY, description = "Ordenação no formato campo,direção (asc ou desc). Campo aceito: iniciadaEm (o nome do campo diferencia maiúsculas). Padrão: iniciadaEm,desc. Sem direção vale asc (D64). Um único sort por pedido: mais de um dá 400, e qualquer outro valor também.")
	@ApiResponse(responseCode = "200", description = "Página de resumos de tentativa.")
	@ApiResponse(responseCode = "400", description = "Parâmetro inválido: page, size, sort, status ou provaId (malformado). provaId de prova inexistente não é erro: dá lista vazia.",
			content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
	ResponseEntity<PaginaResponse<TentativaResumoResponse>> listar(
			@Parameter(description = "Filtro por status: EM_ANDAMENTO, FINALIZADA ou EXPIRADA (maiúsculas). Outro valor dá 400.") String status,
			@Parameter(description = "Filtro pela prova (UUID).") UUID provaId,
			@Parameter(description = "Número da página, a partir de 0. Padrão 0. Negativo ou não numérico dá 400.") String page,
			@Parameter(description = "Itens por página. Padrão 20, máximo 50 (valor maior é reduzido a 50). Zero, negativo ou não numérico dá 400.") String size,
			@Parameter(hidden = true) HttpServletRequest requisicao, @Parameter(hidden = true) UsuarioAutenticado quem);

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

	@Operation(summary = "Salva a resposta de uma questão (só STUDENT)",
			description = "Idempotente: vale a última, e reenviar a mesma não grava nada. Vale o instante em que o pedido chegou: até o prazo mais a tolerância a resposta é aceita. Depois disso a tentativa é expirada, a expiração fica gravada e a resposta é 409. A saída não diz se a alternativa está certa.")
	@ApiResponse(responseCode = "200", description = "A resposta salva.",
			content = @Content(schema = @Schema(implementation = RespostaDaTentativaResponse.class)))
	@ApiResponse(responseCode = "400", description = "Id malformado; corpo ilegível ou de tipo errado; alternativa omitida ou fora de A a E; tempoGastoMs negativo. O tempo acima da duração da prova é conferido depois do 404 e do 409.",
			content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
	@ApiResponse(responseCode = "404", description = "TENTATIVA_NAO_ENCONTRADA (inclusive a de outro aluno) ou QUESTAO_NAO_ENCONTRADA (não é uma questão desta tentativa).",
			content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
	@ApiResponse(responseCode = "409", description = "TENTATIVA_ENCERRADA, com detalhes.motivo FINALIZADA ou EXPIRADA.",
			content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
	ResponseEntity<RespostaDaTentativaResponse> responder(@Parameter(description = "Id público da tentativa (UUID).") UUID id,
			@Parameter(description = "Id público da questão (UUID), como em questoes[].questaoId.") UUID questaoId,
			RespostaRequest dados, @Parameter(hidden = true) UsuarioAutenticado quem);

	@Operation(summary = "Finaliza a tentativa (só STUDENT)",
			description = "Sem corpo. Vale o instante em que o pedido chegou: até o prazo mais a tolerância a tentativa encerra como FINALIZADA, com a nota das respostas salvas. Depois disso ela é encerrada como EXPIRADA, com finalizadaEm igual ao prazo, e a resposta continua sendo 200. Repetir devolve o mesmo corpo, sem recalcular nada. Não traz gabarito: a revisão está em /resultado.")
	@ApiResponse(responseCode = "200", description = "A tentativa encerrada (status FINALIZADA ou EXPIRADA) e a contagem.",
			content = @Content(schema = @Schema(implementation = TentativaFinalizadaResponse.class)))
	@ApiResponse(responseCode = "400", description = "Id malformado.",
			content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
	@ApiResponse(responseCode = "404", description = "TENTATIVA_NAO_ENCONTRADA (inclusive a de outro aluno).",
			content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
	ResponseEntity<TentativaFinalizadaResponse> finalizar(
			@Parameter(description = "Id público da tentativa (UUID).") UUID id,
			@Parameter(hidden = true) UsuarioAutenticado quem);

	@Operation(summary = "Resultado e revisão da tentativa encerrada (só STUDENT)",
			description = "Só depois de a tentativa estar FINALIZADA ou EXPIRADA. Traz o gabarito e a explicação de cada questão, pela versão fixada no início da tentativa: corrigir o gabarito depois não muda o resultado. Se o prazo (mais a tolerância) já passou, a tentativa é expirada e gravada antes de responder. Não é guardado em cache.")
	@ApiResponse(responseCode = "200", description = "O resultado.",
			content = @Content(schema = @Schema(implementation = ResultadoResponse.class)))
	@ApiResponse(responseCode = "400", description = "Id malformado.",
			content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
	@ApiResponse(responseCode = "404", description = "TENTATIVA_NAO_ENCONTRADA (inclusive a de outro aluno).",
			content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
	@ApiResponse(responseCode = "409", description = "TENTATIVA_EM_ANDAMENTO: ainda não foi finalizada. Nada da prova sai nesta resposta.",
			content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
	ResponseEntity<ResultadoResponse> resultado(@Parameter(description = "Id público da tentativa (UUID).") UUID id,
			@Parameter(hidden = true) UsuarioAutenticado quem);

}
