package br.simulado.etec.auth.service;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Configuration;

/** Registra {@link SessoesProperties}: o valor é validado quando o contexto sobe (falha cedo, com mensagem clara). */
@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties(SessoesProperties.class)
public class SessoesConfig {

}
