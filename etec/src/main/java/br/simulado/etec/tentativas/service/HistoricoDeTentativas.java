package br.simulado.etec.tentativas.service;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import br.simulado.etec.shared.exception.AcessoNegadoException;
import br.simulado.etec.shared.paginacao.CamposOrdenaveis;
import br.simulado.etec.shared.paginacao.Filtros;
import br.simulado.etec.shared.security.UsuarioAutenticado;
import br.simulado.etec.tentativas.model.StatusTentativa;
import br.simulado.etec.tentativas.model.Tentativa;
import br.simulado.etec.tentativas.repository.ContagemDaTentativa;
import br.simulado.etec.tentativas.repository.TentativaQuestaoRepository;
import br.simulado.etec.tentativas.repository.TentativaRepository;
import br.simulado.etec.usuarios.model.Usuario;
import br.simulado.etec.usuarios.service.UsuarioService;

/**
 * O histórico do aluno (contrato, seção 6; Q17, Q18; D216 a D220): a lista paginada das tentativas DELE, em resumo.
 *
 * <p>Ordem: (1) o id do usuário, lido em transação curta e própria; (2) as tentativas VENCIDAS DELE são expiradas antes de listar,
 * pelo mesmo método e pela mesma regra do job, uma transação curta por tentativa (a que um pedido ao vivo segura é pulada, sem
 * esperar, e aparece como EM_ANDAMENTO nesta resposta: limitação registrada); (3) a página, o total e as contagens, numa leitura só.
 * Nunca expira nem lista tentativa de outro usuário: o dono vai em TODA consulta.
 *
 * <p>Os acertos e o total de questões são DERIVADOS (D218): uma consulta agrupada para a página inteira, e não uma por item.
 */
@Service
public class HistoricoDeTentativas {

	/** O único campo ordenável é iniciadaEm; o padrão é o mais recente primeiro (o desempate por id crescente vem do conversor). */
	public static final CamposOrdenaveis CAMPOS_ORDENAVEIS = CamposOrdenaveis.de(Sort.by(Sort.Direction.DESC, "iniciadaEm"),
			"iniciadaEm");

	private final TentativaRepository tentativas;

	private final TentativaQuestaoRepository snapshot;

	private final ExpiracaoDeTentativas expiracao;

	private final UsuarioService usuarios;

	private final TransactionTemplate leitura;

	public HistoricoDeTentativas(TentativaRepository tentativas, TentativaQuestaoRepository snapshot,
			ExpiracaoDeTentativas expiracao, UsuarioService usuarios, PlatformTransactionManager gerenteDeTransacao) {
		this.tentativas = tentativas;
		this.snapshot = snapshot;
		this.expiracao = expiracao;
		this.usuarios = usuarios;
		this.leitura = new TransactionTemplate(gerenteDeTransacao);
		this.leitura.setReadOnly(true);
	}

	/** Lista as tentativas do próprio aluno, com os filtros opcionais (nulo = sem o filtro) e a paginação já validada. */
	@Transactional(propagation = Propagation.NEVER)
	public Page<ResumoNoHistorico> listar(UsuarioAutenticado quem, StatusTentativa status, UUID provaId, Pageable pagina) {
		long usuarioId = idDoUsuario(quem);
		expiracao.expirarVencidasDoUsuario(usuarioId);
		return leitura.execute(estado -> {
			Page<Tentativa> lida = tentativas.findAll(filtros(usuarioId, status, provaId), pagina);
			List<Long> ids = lida.getContent().stream().map(Tentativa::getId).toList();
			// página vazia (além do fim, ou sem tentativas): nada a contar, e a consulta não recebe uma lista vazia
			Map<Long, ContagemDaTentativa> contagens = ids.isEmpty() ? Map.of()
					: snapshot.contarDasTentativas(ids).stream()
							.collect(Collectors.toMap(ContagemDaTentativa::tentativaId, Function.identity()));
			return lida.map(tentativa -> {
				ContagemDaTentativa contagem = contagens.get(tentativa.getId());
				return new ResumoNoHistorico(tentativa, contagem == null ? 0 : contagem.total(),
						contagem == null ? 0 : contagem.acertos());
			});
		});
	}

	/** O dono SEMPRE entra, antes de qualquer filtro; os filtros só restringem mais. */
	private static Specification<Tentativa> filtros(long usuarioId, StatusTentativa status, UUID provaId) {
		Specification<Tentativa> doDono = Filtros.igual("usuarioId", usuarioId);
		Specification<Tentativa> doStatus = Filtros.igual("status", status);
		Specification<Tentativa> daProva = provaId == null ? Filtros.<Tentativa>semFiltro()
				: (raiz, consulta, construtor) -> construtor.equal(raiz.get("prova").get("publicId"), provaId);
		return Specification.allOf(doDono, doStatus, daProva);
	}

	/** O id interno do usuário, em transação própria e curta (o filtro de segurança já conferiu que ele existe). */
	private long idDoUsuario(UsuarioAutenticado quem) {
		return usuarios.buscarAtivoPorPublicId(quem.id()).map(Usuario::getId).orElseThrow(AcessoNegadoException::new);
	}

}
