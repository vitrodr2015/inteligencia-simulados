import { Route, Routes } from 'react-router';
import { ProvedorDeAutenticacao } from './auth/ContextoDeAutenticacao';
import { ProvedorDoServico } from './pwa/ContextoDoServico';
import type { ServicoDeAtualizacao } from './pwa/servicoDeAtualizacao';
import { RotaProtegida, RotaPublica } from './auth/Rotas';
import { Layout } from './Layout';
import { Cadastrar } from './paginas/Cadastrar';
import { Entrar } from './paginas/Entrar';
import { Inicio } from './paginas/Inicio';
import { NaoEncontrada } from './paginas/NaoEncontrada';
import { Historico } from './historico/Historico';
import { Painel } from './paginas/Painel';
import { Tentativa } from './paginas/Tentativa';
import { Resultado } from './resultado/Resultado';
import type { Gerente } from './sessao/gerente';
import { modeloDaRotaDoHistorico, modeloDaRotaDoResultado } from './rotas';
import { obterGerente } from './sessao/instancia';

/** `gerente` e `servicoDeAtualizacao` só são passados nos testes; no app valem o da aba e o service worker real. */
export function App({
  gerente,
  servicoDeAtualizacao,
}: {
  gerente?: Gerente;
  servicoDeAtualizacao?: ServicoDeAtualizacao;
}) {
  return (
    <ProvedorDeAutenticacao gerente={gerente ?? obterGerente()}>
      <ProvedorDoServico servico={servicoDeAtualizacao}>
        <Routes>
          <Route element={<Layout />}>
            <Route element={<RotaProtegida />}>
              <Route index element={<Painel />} />
              <Route path="tentativas/:id" element={<Tentativa />} />
              <Route path={modeloDaRotaDoResultado} element={<Resultado />} />
              <Route path={modeloDaRotaDoHistorico} element={<Historico />} />
            </Route>
            <Route element={<RotaPublica />}>
              <Route path="entrar" element={<Entrar />} />
              <Route path="cadastro" element={<Cadastrar />} />
            </Route>
            <Route path="termos" element={<Inicio />} />
            <Route path="*" element={<NaoEncontrada />} />
          </Route>
        </Routes>
      </ProvedorDoServico>
    </ProvedorDeAutenticacao>
  );
}
