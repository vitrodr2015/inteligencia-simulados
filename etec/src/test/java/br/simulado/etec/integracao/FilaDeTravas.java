package br.simulado.etec.integracao;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.concurrent.TimeUnit;

import org.testcontainers.mysql.MySQLContainer;

/**
 * Quantas transações estão, AGORA, esperando uma trava de linha ou de tabela do InnoDB. É o que os testes de concorrência usam para
 * saber que um pedido já entrou na fila antes de mandar o próximo, ou antes de mudar os dados por outra conexão.
 *
 * <p>A fonte é o {@code performance_schema.data_locks}, lido ao vivo. NÃO troque por {@code information_schema.innodb_trx}: o MySQL
 * serve aquela tabela de um cache que só é renovado depois de 0,1 s sem leitura. Um teste que começava logo depois de outro via a
 * fila do ANTERIOR, que já não existia, e seguia sem o próprio pedido estar esperando: a ordem entre os pedidos virava sorte (a
 * falha intermitente "esperava 404, veio 201" da exclusão de prova) e um teste que muda os dados "enquanto o pedido espera" podia
 * mudá-los antes de ele chegar.
 *
 * <p>A ordem de SAÍDA da fila: o InnoDB não promete ordem de chegada (desde o 8.0.20 ele escolhe quem recebe a trava pelo número de
 * transações que cada um bloqueia, e a chegada só desempata). Nos testes que fixam a ordem, os dois pedidos têm a trava disputada
 * como primeira leitura e não seguram mais nada, então ninguém espera por eles, os dois pesos são iguais e vale a chegada. Se um
 * teste novo puser na fila um pedido que já segura outra trava disputada, essa premissa deixa de valer.
 */
public final class FilaDeTravas {

	private static final String ESPERANDO = "SELECT COUNT(DISTINCT ENGINE_TRANSACTION_ID) FROM performance_schema.data_locks "
			+ "WHERE LOCK_STATUS = 'WAITING'";

	private FilaDeTravas() {
	}

	/** A contagem deste instante. Consultada como root, que enxerga o performance_schema. */
	public static int quantasEsperam(MySQLContainer mysql) throws SQLException {
		try (Connection root = conectarComoRoot(mysql); Statement comando = root.createStatement()) {
			return contar(comando);
		}
	}

	/** Espera haver pelo menos {@code quantas} transações na fila; falha depois de 30 s. */
	public static void esperar(MySQLContainer mysql, int quantas) throws SQLException, InterruptedException {
		long limite = System.nanoTime() + TimeUnit.SECONDS.toNanos(30);
		try (Connection root = conectarComoRoot(mysql); Statement comando = root.createStatement()) {
			while (System.nanoTime() < limite) {
				if (contar(comando) >= quantas) {
					return;
				}
				Thread.sleep(20);
			}
		}
		throw new AssertionError("não chegou a haver " + quantas + " requisição(ões) esperando por uma trava");
	}

	private static Connection conectarComoRoot(MySQLContainer mysql) throws SQLException {
		return DriverManager.getConnection(mysql.getJdbcUrl(), "root", mysql.getPassword());
	}

	private static int contar(Statement comando) throws SQLException {
		try (ResultSet resultado = comando.executeQuery(ESPERANDO)) {
			resultado.next();
			return resultado.getInt(1);
		}
	}

}
