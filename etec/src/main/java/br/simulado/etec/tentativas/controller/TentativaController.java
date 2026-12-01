package br.simulado.etec.tentativas.controller;

import java.net.URI;
import java.util.UUID;

import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import br.simulado.etec.shared.security.UsuarioAutenticado;
import br.simulado.etec.tentativas.dto.RespostaDaTentativaResponse;
import br.simulado.etec.tentativas.dto.RespostaRequest;
import br.simulado.etec.tentativas.dto.ResultadoResponse;
import br.simulado.etec.tentativas.dto.TentativaFinalizadaResponse;
import br.simulado.etec.tentativas.dto.TentativaRequest;
import br.simulado.etec.tentativas.dto.TentativaResponse;
import br.simulado.etec.tentativas.mapper.TentativaMapper;
import br.simulado.etec.tentativas.service.TentativaService;
import jakarta.validation.Valid;

/** Só HTTP. O dono vem sempre do usuário autenticado, nunca do pedido. Documentação em {@link TentativaControllerDocs}. */
@RestController
@RequestMapping(path = "/api/v1/tentativas", produces = MediaType.APPLICATION_JSON_VALUE)
public class TentativaController implements TentativaControllerDocs {

	private final TentativaService servico;

	public TentativaController(TentativaService servico) {
		this.servico = servico;
	}

	@Override
	@PostMapping(consumes = MediaType.APPLICATION_JSON_VALUE)
	public ResponseEntity<TentativaResponse> iniciar(@Valid @RequestBody TentativaRequest dados,
			@AuthenticationPrincipal UsuarioAutenticado quem) {
		TentativaResponse criada = TentativaMapper.paraResponse(servico.iniciar(quem, dados.provaId()));
		return ResponseEntity.created(URI.create("/api/v1/tentativas/" + criada.id())).body(criada);
	}

	@Override
	@GetMapping("/{id}")
	public ResponseEntity<TentativaResponse> buscar(@PathVariable UUID id, @AuthenticationPrincipal UsuarioAutenticado quem) {
		return ResponseEntity.ok(TentativaMapper.paraResponse(servico.buscar(quem, id)));
	}

	@Override
	@PutMapping(path = "/{id}/respostas/{questaoId}", consumes = MediaType.APPLICATION_JSON_VALUE)
	public ResponseEntity<RespostaDaTentativaResponse> responder(@PathVariable UUID id, @PathVariable UUID questaoId,
			@Valid @RequestBody RespostaRequest dados, @AuthenticationPrincipal UsuarioAutenticado quem) {
		return ResponseEntity.ok(TentativaMapper
				.paraResposta(servico.responder(quem, id, questaoId, dados.letra(), dados.getTempoGastoMs())));
	}

	@Override
	@PostMapping("/{id}/finalizar")
	public ResponseEntity<TentativaFinalizadaResponse> finalizar(@PathVariable UUID id,
			@AuthenticationPrincipal UsuarioAutenticado quem) {
		return ResponseEntity.ok(TentativaMapper.paraFinalizada(servico.finalizar(quem, id)));
	}

	/** Traz gabarito: nenhum cache pode guardar esta resposta (D209). */
	@Override
	@GetMapping("/{id}/resultado")
	public ResponseEntity<ResultadoResponse> resultado(@PathVariable UUID id, @AuthenticationPrincipal UsuarioAutenticado quem) {
		return ResponseEntity.ok().cacheControl(CacheControl.noStore())
				.body(TentativaMapper.paraResultado(servico.resultado(quem, id)));
	}

}
