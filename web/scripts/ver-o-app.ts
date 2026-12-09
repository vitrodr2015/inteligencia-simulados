// Sobe um ambiente LOCAL e descartável para ver e testar o app no navegador (fatia 8a, D289): banco MySQL em Docker, a API, as provas
// fictícias, um aluno de teste e o front (build + vite preview). `npm run ver-o-app` sobe; `npm run ver-o-app:parar` desliga e limpa.
// Opções: --tentativas=N (0 a 60), --porta-api=P, --porta-app=P. Tudo é FICTÍCIO; os segredos nascem aleatórios na memória e nunca vão
// para arquivo nem para a tela (só o e-mail e a senha do aluno de teste). Guia: web/COMO-VER-O-APP.md.
import { criarDependenciasReais } from '../ferramentas/real.ts';
import { lerOpcoes, ErroDeUso } from '../ferramentas/opcoes.ts';
import { parar, subir } from '../ferramentas/orquestrador.ts';
import { gerarSegredos, mascarar, segredosQueNaoSaem } from '../ferramentas/segredos.ts';

const segredos = gerarSegredos();
const naoSaem = segredosQueNaoSaem(segredos);
try {
  const opcoes = lerOpcoes(process.argv.slice(2));
  const dependencias = criarDependenciasReais(segredos);
  if (opcoes.comando === 'parar') {
    const restos = await parar(dependencias);
    process.exit(restos.length === 0 ? 0 : 1);
  }
  await subir(dependencias, opcoes);
  process.exit(0);
} catch (erro) {
  const mensagem = mascarar(erro instanceof Error ? erro.message : String(erro), naoSaem);
  process.stderr.write(`${erro instanceof ErroDeUso ? 'ERRO' : 'FALHOU'}: ${mensagem}\n`);
  process.exit(erro instanceof ErroDeUso ? 2 : 1);
}
