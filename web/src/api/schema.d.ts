// GERADO: não edite à mão. Gerado por `npm run api:gen` a partir de etec/docs/openapi.json.
// Se a API mudou: atualize o instantâneo no backend (D225), rode `npm run api:gen` e commite este arquivo.

export interface paths {
    "/api/v1/admin/importacoes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Importa questões em lote numa prova que já existe (só ADMIN)
         * @description Tudo ou nada: se um item falha, nada é gravado. A importação não cria nem altera a prova, que precisa estar em RASCUNHO. Cada item tem os mesmos campos e regras do cadastro unitário. De 1 a 100 questões e corpo de até 2 MiB (2.097.152 bytes). Questão que já existe no numero com o mesmo conteúdo é ignorada e contada, mesmo que subtópico, gabarito, dificuldade ou explicação venham diferentes (o que está gravado se vê em GET /admin/questoes) e mesmo que o subtópico tenha sido desativado. Vale o primeiro item que falha, na ordem do lote, exceto os conflitos de conteúdo no numero, que saem todos num único 409 no fim.
         */
        post: operations["importacao_importar"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/provas": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Cria uma prova (só ADMIN)
         * @description A prova nasce em RASCUNHO, antes das questões. Banca, ano e semestre são opcionais; a unicidade por banca + ano + semestre só vale com os três preenchidos. O Location aponta para o novo recurso.
         */
        post: operations["prova_criar"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/provas/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Altera uma prova em rascunho (só ADMIN)
         * @description Substituição total: o campo opcional omitido (banca, ano, semestre, fonteUrl) vira nulo. Só em RASCUNHO. A quantidadeQuestoes pode mudar, mas não pode ficar abaixo do maior número de questão já cadastrado. Status e datas enviados no corpo são ignorados. Sem mudança de valor, nada é gravado.
         */
        put: operations["prova_atualizar"];
        post?: never;
        /**
         * Apaga uma prova em rascunho (só ADMIN)
         * @description Só vale em prova em RASCUNHO. Apaga a prova e todas as questões dela, numa transação só: ou tudo, ou nada. Não tem volta. Prova publicada não se apaga. Se alguma questão já foi publicada, nada é apagado, e detalhes.numerosPublicados traz os números (a API não produz esse estado numa prova em rascunho).
         */
        delete: operations["prova_apagar"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/provas/{id}/gabarito": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Aplica o gabarito em lote nas questões de uma prova (só ADMIN)
         * @description Parcial: só as questões citadas mudam. De 1 a 100 itens, sem número repetido, gabarito de A a E obrigatório (não apaga gabarito). A prova precisa estar em RASCUNHO, e o gabarito vai para o rascunho aberto de cada questão, inclusive o de uma questão já publicada que ganhou versão nova. Tudo ou nada. atualizadas conta só as que mudaram: repetir o mesmo lote devolve 0. Primeiro vêm todos os números que não existem na prova (400); depois, todas as questões sem rascunho aberto (409).
         */
        put: operations["gabarito_aplicar"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/provas/{id}/questoes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Cadastra uma questão numa prova (só ADMIN)
         * @description A questão nasce em RASCUNHO, na versão 1. A prova precisa estar em RASCUNHO. O número vai de 1 até a quantidadeQuestoes da prova. Se o número já tem a MESMA questão (mesmo conteúdo do enunciado, apoio, imagem e alternativas), responde 200 com a questão já gravada (idempotente); com conteúdo diferente, 409 QUESTAO_NUMERO_EM_CONFLITO com detalhes.numerosEmConflito. Subtópico, gabarito, dificuldade e explicação não entram na comparação: se divergem, a resposta mostra o que está gravado.
         */
        post: operations["questao_cadastrar"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/questoes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Lista as questões (só ADMIN)
         * @description Lista paginada. De cada questão vem só a versão mais recente: o rascunho aberto, se houver, senão a última publicada. Os filtros são opcionais e agem sobre essa versão. Um provaId ou subtopicoId que não existe não é erro: devolve a lista vazia. Ordem fixa por numero crescente. Página além do fim devolve 200 com a lista vazia.
         */
        get: operations["questao_listar"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/questoes/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Busca uma questão pelo id (só ADMIN)
         * @description Sem versao, devolve o rascunho aberto, se houver, senão a última publicada. Com ?versao=n, devolve essa versão, inclusive uma ARQUIVADA.
         */
        get: operations["questao_buscar"];
        /**
         * Altera o rascunho de uma questão (só ADMIN)
         * @description ATENÇÃO: é substituição total. Um PUT que omite o gabarito APAGA o gabarito gravado, e o mesmo vale para explicação, texto de apoio, grupo, imagem e dificuldade. Só altera o rascunho aberto: questão sem rascunho dá 409 (é preciso criar uma nova versão), e o status da prova não importa; editar a questão não altera a prova. numero e provaId são opcionais e não mudam. O subtópico só precisa estar ativo quando é trocado. A identidade da questão não muda: reenviar o conteúdo original pelo cadastro continua respondendo que ela já existe. Sem mudança de valor, nada é gravado.
         */
        put: operations["questao_atualizar"];
        post?: never;
        /**
         * Apaga o rascunho de uma questão, ou a questão nunca publicada (só ADMIN)
         * @description Questão nunca publicada, em prova em rascunho: é apagada inteira, e o número fica livre para cadastrar ou reimportar. Questão que já foi publicada: apaga só o rascunho aberto, e a versão publicada continua valendo; o número da versão descartada pode ser usado de novo. Versão publicada ou arquivada nunca é apagada. Não tem volta.
         */
        delete: operations["questao_apagar"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/questoes/{id}/publish": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * Publica o rascunho de uma questão de prova publicada (só ADMIN)
         * @description Sem corpo. Só vale em prova PUBLICADA (numa prova em rascunho, publicar a prova é que publica as questões). Publica o rascunho aberto, com as mesmas conferências da publicação da prova: gabarito, subtópico ativo (de matéria ativa) do programa da prova e imagem de um host permitido hoje. Com problema, nada muda, e detalhes.questoesPendentes traz todos como {numero, motivo}. Sem problema, a versão publicada anterior vira ARQUIVADA na mesma transação; ela continua legível por ?versao=n e nunca mais muda. Publicar não tem volta e não é idempotente: sem rascunho aberto, 409.
         */
        patch: operations["questao_publicar"];
        trace?: never;
    };
    "/api/v1/admin/questoes/{id}/versoes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Abre uma versão nova da questão (só ADMIN)
         * @description Sem corpo. Cria um RASCUNHO com cópia completa da versão publicada: texto de apoio, grupo, enunciado, imagem, subtópico (mesmo que esteja desativado), alternativas, gabarito, dificuldade e explicação. O número da versão é o maior que existe mais 1. numero, provaId e a identidade da questão não mudam. A questão precisa ter versão publicada e nenhum rascunho aberto. A versão publicada continua valendo até o rascunho ser publicado.
         */
        post: operations["questao_criarVersao"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/logout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Encerra uma sessão (logout)
         * @description Anônimo: o refresh token no corpo é a credencial. Responde 204 para qualquer texto presente (malformado, desconhecido, vencido, já revogado ou de outro tipo) e revoga SÓ o refresh enviado, quando a assinatura é válida. NÃO derruba o access token vivo: ele vale até vencer (no máximo 15 minutos).
         */
        post: operations["auth_logout"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/refresh": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Troca o refresh token por um par novo
         * @description O refresh vai só no corpo. Um access token enviado aqui dá 401. Cada refresh vale uma vez só: o usado é revogado. Exceção, a janela de reaproveitamento (D226 a D229): um refresh já trocado pode ser reapresentado UMA vez nos primeiros 30 s depois da troca (padrão, configurável no servidor), enquanto o refresh que a troca gerou ainda não foi usado; nesse caso a resposta é 200 com um par NOVO e o refresh gerado antes é revogado (um só refresh vivo). O access token do par antigo não muda e vale até vencer. O cliente não deve repetir um refresh de resultado desconhecido depois de cerca de 20 s (D233). A resposta leva Cache-Control: no-store.
         */
        post: operations["auth_refresh"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/register": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Cadastra um aluno
         * @description Cria sempre um STUDENT. Responde 201 com o usuário, sem tokens e sem Location: o aluno entra depois pelo signin.
         */
        post: operations["auth_registrar"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/signin": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Entra com e-mail e senha
         * @description Devolve o par de tokens. Qualquer falha (usuário inexistente, senha errada, conta excluída) dá o mesmo 401. A resposta leva Cache-Control: no-store.
         */
        post: operations["auth_signin"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/materias": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Lista as matérias
         * @description Lista paginada, com filtros opcionais e ordenação. Página além do fim devolve 200 com a lista vazia. O STUDENT só vê matérias ativas e recebe 400 (PARAMETRO_INVALIDO) se enviar ativo=false; o ADMIN vê todas.
         */
        get: operations["materia_listar"];
        put?: never;
        /**
         * Cria uma matéria
         * @description Nasce ativa. O Location aponta para o novo recurso.
         */
        post: operations["materia_criar"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/materias/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Busca uma matéria pelo id
         * @description Para o STUDENT, matéria inativa dá o mesmo 404 da inexistente.
         */
        get: operations["materia_buscar"];
        /**
         * Troca nome e descrição
         * @description Nunca altera o estado ativo.
         */
        put: operations["materia_atualizar"];
        post?: never;
        /**
         * Apaga a matéria
         * @description Atômico: uma instrução só. Uma matéria com subtópicos (ativos ou não) não pode ser apagada.
         */
        delete: operations["materia_apagar"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/materias/{id}/disable": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * Desativa a matéria
         * @description Idempotente: repetir devolve o mesmo resultado.
         */
        patch: operations["materia_desativar"];
        trace?: never;
    };
    "/api/v1/materias/{id}/enable": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * Ativa a matéria
         * @description Idempotente: repetir devolve o mesmo resultado.
         */
        patch: operations["materia_ativar"];
        trace?: never;
    };
    "/api/v1/me": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Devolve o usuário logado
         * @description O mesmo corpo do 201 do cadastro.
         */
        get: operations["me_me"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/senha": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Troca a senha do usuário logado
         * @description Exige a senha atual. Responde 204 sem tokens e com Cache-Control: no-store. Depois da troca, TODOS os tokens antigos (access e refresh) deixam de valer: é preciso entrar de novo com a senha nova. STUDENT: nova senha de 8 a 72 bytes. ADMIN: de 12 a 72 bytes, sem espaço nas pontas, sem quebra de linha e sem texto de exemplo. Errar a senha atual conta num limite por usuário.
         */
        post: operations["senha_trocar"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/provas": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Lista as provas (aluno e ADMIN)
         * @description Lista paginada, com filtros opcionais e ordenação. Página além do fim devolve 200 com a lista vazia. Com sort por ano, as provas sem ano ficam no fim na ordem decrescente (o padrão) e no início na crescente. O ADMIN vê todas, na visão completa (ProvaResponse). O aluno vê só as PUBLICADAS, com os mesmos filtros de ano e semestre, a mesma ordenação e a mesma paginação (os totais contam só as publicadas), na visão resumida (ProvaDoAlunoResponse). O aluno não pode enviar status: com qualquer valor, 400.
         */
        get: operations["prova_listar"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/provas/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Busca uma prova pelo id (aluno e ADMIN)
         * @description O ADMIN recebe a visão completa (ProvaResponse); o aluno, a resumida (ProvaDoAlunoResponse). Para o aluno, prova em rascunho não existe: 404 PROVA_NAO_ENCONTRADA, o mesmo de um id inexistente.
         */
        get: operations["prova_buscar"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/provas/{id}/publish": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * Publica a prova e as questões dela (só ADMIN)
         * @description Sem corpo. Publica a prova e, em cascata, o rascunho de todas as questões, numa transação só. A prova precisa estar em RASCUNHO (publicar de novo dá 409) e ter as questões de 1 a quantidadeQuestoes, cada uma com rascunho aberto, gabarito, subtópico ativo (de matéria ativa) do programa da prova e imagem de um host permitido na configuração atual. Havendo qualquer problema, nada é publicado, e detalhes.questoesPendentes traz TODOS, como {numero, motivo}, em ordem de número: QUESTAO_AUSENTE, QUESTAO_SEM_RASCUNHO, SEM_GABARITO, SUBTOPICO_INATIVO, SUBTOPICO_DE_OUTRO_PROGRAMA ou IMAGEM_NAO_PERMITIDA. Publicar não tem volta: depois, a prova não aceita edição, questão nova, importação nem gabarito em lote.
         */
        patch: operations["prova_publicar"];
        trace?: never;
    };
    "/api/v1/subtopicos": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Lista os subtópicos
         * @description Lista paginada, com filtros opcionais e ordenação. Página além do fim devolve 200 com a lista vazia. O STUDENT só vê subtópicos ativos de matéria ativa e recebe 400 (PARAMETRO_INVALIDO) se enviar ativo=false; o ADMIN vê todos.
         */
        get: operations["subtopico_listar"];
        put?: never;
        /**
         * Cria um subtópico
         * @description Nasce ativo. A matéria (materiaId) é obrigatória, precisa existir (senão 400) e estar ativa (senão 409 MATERIA_INATIVA). O nome é único dentro da matéria. O Location aponta para o novo recurso.
         */
        post: operations["subtopico_criar"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/subtopicos/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Busca um subtópico pelo id
         * @description Para o STUDENT, subtópico inativo ou de matéria inativa dá o mesmo 404 do inexistente.
         */
        get: operations["subtopico_buscar"];
        /**
         * Troca o nome do subtópico
         * @description Substituição total. Permitido com a matéria desativada. A matéria não muda: materiaId é opcional e, se vier, tem de ser o atual (senão 400 CAMPO_IMUTAVEL, avaliado depois do 404 e do 409). Nunca altera o estado ativo.
         */
        put: operations["subtopico_atualizar"];
        post?: never;
        /**
         * Apaga o subtópico
         * @description Atômico: uma instrução só. Um subtópico que tem questão, em qualquer estado, não pode ser apagado.
         */
        delete: operations["subtopico_apagar"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/subtopicos/{id}/disable": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * Desativa o subtópico
         * @description Idempotente: repetir devolve o mesmo resultado e não altera atualizadoEm. Permitido com a matéria desativada.
         */
        patch: operations["subtopico_desativar"];
        trace?: never;
    };
    "/api/v1/subtopicos/{id}/enable": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * Ativa o subtópico
         * @description Idempotente: um subtópico que já está ativo responde 200 sem efeito, mesmo com a matéria desativada. Ativar um subtópico inativo de matéria desativada dá 409 MATERIA_INATIVA.
         */
        patch: operations["subtopico_ativar"];
        trace?: never;
    };
    "/api/v1/tentativas": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Lista o histórico de tentativas do próprio aluno (só STUDENT)
         * @description Lista paginada, da mais recente para a mais antiga (empate pelo id interno, crescente), só das tentativas do próprio aluno: nenhuma de outro aluno aparece, nem nos totais. Cada item é um resumo, sem questões, gabarito nem explicação. Antes de listar, as tentativas vencidas DO PRÓPRIO aluno são expiradas e gravadas (nunca as de outros). A que um pedido em andamento segura nesse instante não é esperada: aparece como EM_ANDAMENTO nesta resposta. Em andamento, finalizadaEm, acertos e nota vêm nulos. Página além do fim devolve 200 com a lista vazia.
         */
        get: operations["tentativa_listar"];
        put?: never;
        /**
         * Inicia uma tentativa (só STUDENT)
         * @description Fixa a versão publicada de cada questão e define o prazo no servidor. A resposta é a tentativa completa, igual à do GET. Mudança posterior na prova não altera a tentativa. Se a tentativa aberta dessa prova já venceu, ela é expirada e uma nova é criada. Datas, status e nota enviados no corpo são ignorados.
         */
        post: operations["tentativa_iniciar"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/tentativas/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Lê uma tentativa do próprio aluno (só STUDENT)
         * @description Questões do início, sem gabarito nem explicação. Se o prazo (mais a tolerância) já passou, a tentativa é expirada e gravada antes da resposta. A tentativa de outro aluno responde como a inexistente.
         */
        get: operations["tentativa_buscar"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/tentativas/{id}/finalizar": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Finaliza a tentativa (só STUDENT)
         * @description Sem corpo. Vale o instante em que o pedido chegou: até o prazo mais a tolerância a tentativa encerra como FINALIZADA, com a nota das respostas salvas. Depois disso ela é encerrada como EXPIRADA, com finalizadaEm igual ao prazo, e a resposta continua sendo 200. Repetir devolve o mesmo corpo, sem recalcular nada. Não traz gabarito: a revisão está em /resultado.
         */
        post: operations["tentativa_finalizar"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/tentativas/{id}/respostas/{questaoId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Salva a resposta de uma questão (só STUDENT)
         * @description Idempotente: vale a última, e reenviar a mesma não grava nada. Vale o instante em que o pedido chegou: até o prazo mais a tolerância a resposta é aceita. Depois disso a tentativa é expirada, a expiração fica gravada e a resposta é 409. A saída não diz se a alternativa está certa.
         */
        put: operations["tentativa_responder"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/tentativas/{id}/resultado": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Resultado e revisão da tentativa encerrada (só STUDENT)
         * @description Só depois de a tentativa estar FINALIZADA ou EXPIRADA. Traz o gabarito e a explicação de cada questão, pela versão fixada no início da tentativa: corrigir o gabarito depois não muda o resultado. Se o prazo (mais a tolerância) já passou, a tentativa é expirada e gravada antes de responder. Não é guardado em cache.
         */
        get: operations["tentativa_resultado"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/termos/vigente": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Devolve os termos de uso vigentes
         * @description A versão devolvida é o valor que o cadastro precisa enviar em aceiteTermosVersao.
         */
        get: operations["termos_vigente"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        AlternativaDaTentativaResponse: {
            letra: string;
            texto: string;
        };
        /** @description Alternativa da questão. */
        AlternativaRequest: {
            /** @description Letra da alternativa: A, B, C, D ou E (maiúscula). */
            letra: string;
            /** @description Texto da alternativa, de 1 a 2000 caracteres, sem espaços nas pontas. Só as marcações b, u, i, sup, sub e br. */
            texto: string;
        };
        /** @description Alternativa. */
        AlternativaResponse: {
            letra: string;
            texto: string;
        };
        CampoInvalido: {
            campo: string;
            mensagem: string;
        };
        ErrorResponse: {
            campos?: components["schemas"]["CampoInvalido"][];
            /** @enum {string} */
            codigo: "VALIDACAO_FALHOU" | "CORPO_ILEGIVEL" | "PARAMETRO_AUSENTE" | "PARAMETRO_INVALIDO" | "RECURSO_NAO_ENCONTRADO" | "METODO_NAO_PERMITIDO" | "FORMATO_NAO_ACEITO" | "TIPO_NAO_SUPORTADO" | "CONFLITO" | "ERRO_INTERNO" | "ORDENACAO_INVALIDA" | "CAMPO_IMUTAVEL" | "MATERIA_NOME_DUPLICADO" | "MATERIA_NAO_ENCONTRADA" | "MATERIA_COM_SUBTOPICOS" | "MATERIA_INATIVA" | "SUBTOPICO_NOME_DUPLICADO" | "SUBTOPICO_NAO_ENCONTRADO" | "PROVA_NAO_ENCONTRADA" | "PROVA_DUPLICADA" | "PROVA_NAO_EDITAVEL" | "PROVA_COM_QUESTOES_ACIMA_DA_QUANTIDADE" | "PROVA_COM_QUESTOES_PENDENTES" | "QUESTAO_SEM_RASCUNHO" | "QUESTAO_COM_RASCUNHO" | "QUESTAO_COM_PENDENCIAS" | "PROVA_COM_QUESTOES_PUBLICADAS" | "PROVA_NAO_PUBLICADA" | "RECURSO_OCUPADO" | "QUESTAO_NAO_ENCONTRADA" | "QUESTAO_NUMERO_EM_CONFLITO" | "SUBTOPICO_INATIVO" | "SUBTOPICO_COM_QUESTOES" | "CORPO_MUITO_GRANDE" | "NAO_AUTENTICADO" | "CREDENCIAIS_INVALIDAS" | "TOKEN_INVALIDO" | "ACESSO_NEGADO" | "EMAIL_DUPLICADO" | "REQUISICAO_INVALIDA" | "LIMITE_EXCEDIDO" | "SENHA_ATUAL_INCORRETA" | "ENTITLEMENT_NEGADO" | "TENTATIVA_NAO_ENCONTRADA" | "TENTATIVA_EM_ANDAMENTO" | "TENTATIVA_ENCERRADA";
            dataHora: string;
            detalhes?: {
                [key: string]: unknown;
            };
            erro: string;
            mensagem: string;
            /** Format: int32 */
            status: number;
        };
        /** @description Gabarito em lote: só as questões citadas mudam. */
        GabaritoRequest: {
            /** @description De 1 a 100 itens, sem número repetido. */
            itens: components["schemas"]["ItemDoGabaritoRequest"][];
        };
        /** @description Resultado do gabarito em lote. */
        GabaritoResponse: {
            /**
             * Format: int32
             * @description Quantas questões tiveram o gabarito realmente alterado. As que já tinham a mesma letra não contam.
             */
            atualizadas: number;
        };
        /** @description Lote de questões a importar numa prova que já existe. */
        ImportacaoRequest: {
            /**
             * Format: uuid
             * @description Id público da prova-alvo (UUID). A prova precisa existir e estar em RASCUNHO.
             */
            provaId: string;
            /** @description De 1 a 100 questões, com os mesmos campos do cadastro unitário. Números sem repetição no lote. */
            questoes: components["schemas"]["QuestaoRequest"][];
        };
        /** @description Resultado da importação. */
        ImportacaoResponse: {
            /**
             * Format: uuid
             * @description Id público da prova-alvo.
             */
            provaId: string;
            /**
             * Format: int32
             * @description Questões gravadas nesta chamada.
             */
            questoesCriadas: number;
            /**
             * Format: int32
             * @description Questões que já existiam com o mesmo conteúdo no mesmo numero: nada foi gravado nelas.
             */
            questoesIgnoradas: number;
        };
        /** @description O gabarito de uma questão, identificada pelo número dela na prova. */
        ItemDoGabaritoRequest: {
            /** @description Letra do gabarito: A, B, C, D ou E. Obrigatória: este lote não apaga gabarito. */
            gabarito: string;
            /**
             * Format: int32
             * @description Número da questão na prova.
             */
            numero: number;
        };
        ItemDoResultadoResponse: {
            /** @description Letra marcada (A a E); nula quando ficou em branco. */
            alternativaMarcada: string | null;
            /** @description Se a alternativa marcada é a certa; falso para a em branco. */
            correta: boolean;
            /** @description Explicação da versão fixada no início; nula quando não há. */
            explicacao: string | null;
            /** @description Letra certa, pela versão da questão fixada no início da tentativa. */
            gabarito: string;
            /**
             * Format: int32
             * @description Posição da questão na prova, de 1 a N.
             */
            ordem: number;
            /**
             * Format: uuid
             * @description Mesmo valor de questoes[].questaoId da tentativa.
             */
            questaoId: string;
        };
        /** @description Dados de uma matéria. Campos de saída (id, ativo, datas) enviados no corpo são ignorados. */
        MateriaRequest: {
            /** @description Descrição opcional, de até 255 caracteres. Os espaços das pontas são removidos; em branco vira nula. */
            descricao?: string;
            /** @description Nome da matéria (2 a 100 caracteres, sem espaços nas pontas). Único, sem distinguir maiúsculas e acentos. */
            nome: string;
        };
        /** @description Matéria. */
        MateriaResponse: {
            /** @description Nasce true; só muda por disable/enable. */
            ativo: boolean;
            /**
             * Format: date-time
             * @description Última alteração, em UTC com três casas de milissegundos.
             */
            atualizadoEm: string;
            /**
             * Format: date-time
             * @description Criação, em UTC com três casas de milissegundos.
             */
            criadoEm: string;
            /** @description Descrição, ou nulo se não informada. */
            descricao: string | null;
            /**
             * Format: uuid
             * @description Identificador público (UUID).
             */
            id: string;
            /** @description Nome da matéria. */
            nome: string;
        };
        /** @description Página de resultados. */
        PaginaResponseMateriaResponse: {
            /** @description Itens da página. */
            conteudo: components["schemas"]["MateriaResponse"][];
            /**
             * Format: int32
             * @description Número da página, a partir de 0.
             */
            pagina: number;
            /**
             * Format: int32
             * @description Tamanho de página aplicado (no máximo 50).
             */
            tamanho: number;
            /**
             * Format: int64
             * @description Total de itens que casam com os filtros, em todas as páginas.
             */
            totalElementos: number;
            /**
             * Format: int32
             * @description Total de páginas para o tamanho aplicado.
             */
            totalPaginas: number;
        };
        /** @description Página de resultados. */
        PaginaResponseProvaDeLeitura: {
            /** @description Itens da página. */
            conteudo: components["schemas"]["ProvaDeLeitura"][];
            /**
             * Format: int32
             * @description Número da página, a partir de 0.
             */
            pagina: number;
            /**
             * Format: int32
             * @description Tamanho de página aplicado (no máximo 50).
             */
            tamanho: number;
            /**
             * Format: int64
             * @description Total de itens que casam com os filtros, em todas as páginas.
             */
            totalElementos: number;
            /**
             * Format: int32
             * @description Total de páginas para o tamanho aplicado.
             */
            totalPaginas: number;
        };
        /** @description Página de resultados. */
        PaginaResponseQuestaoResponse: {
            /** @description Itens da página. */
            conteudo: components["schemas"]["QuestaoResponse"][];
            /**
             * Format: int32
             * @description Número da página, a partir de 0.
             */
            pagina: number;
            /**
             * Format: int32
             * @description Tamanho de página aplicado (no máximo 50).
             */
            tamanho: number;
            /**
             * Format: int64
             * @description Total de itens que casam com os filtros, em todas as páginas.
             */
            totalElementos: number;
            /**
             * Format: int32
             * @description Total de páginas para o tamanho aplicado.
             */
            totalPaginas: number;
        };
        /** @description Página de resultados. */
        PaginaResponseSubtopicoResponse: {
            /** @description Itens da página. */
            conteudo: components["schemas"]["SubtopicoResponse"][];
            /**
             * Format: int32
             * @description Número da página, a partir de 0.
             */
            pagina: number;
            /**
             * Format: int32
             * @description Tamanho de página aplicado (no máximo 50).
             */
            tamanho: number;
            /**
             * Format: int64
             * @description Total de itens que casam com os filtros, em todas as páginas.
             */
            totalElementos: number;
            /**
             * Format: int32
             * @description Total de páginas para o tamanho aplicado.
             */
            totalPaginas: number;
        };
        /** @description Página de resultados. */
        PaginaResponseTentativaResumoResponse: {
            /** @description Itens da página. */
            conteudo: components["schemas"]["TentativaResumoResponse"][];
            /**
             * Format: int32
             * @description Número da página, a partir de 0.
             */
            pagina: number;
            /**
             * Format: int32
             * @description Tamanho de página aplicado (no máximo 50).
             */
            tamanho: number;
            /**
             * Format: int64
             * @description Total de itens que casam com os filtros, em todas as páginas.
             */
            totalElementos: number;
            /**
             * Format: int32
             * @description Total de páginas para o tamanho aplicado.
             */
            totalPaginas: number;
        };
        /** @description Prova: a visão do ADMIN (ProvaResponse) ou a do aluno (ProvaDoAlunoResponse), conforme o papel. */
        ProvaDeLeitura: components["schemas"]["ProvaResponse"] | components["schemas"]["ProvaDoAlunoResponse"];
        /** @description Prova publicada, na visão do aluno. */
        ProvaDoAlunoResponse: {
            /**
             * Format: int32
             * @description Ano, ou nulo se não informado.
             */
            ano: number | null;
            /** @description Banca, ou nulo se não informada. */
            banca: string | null;
            /**
             * Format: int32
             * @description Duração em minutos.
             */
            duracaoMinutos: number;
            /** @description Endereço da fonte, ou nulo se não informado. */
            fonteUrl: string | null;
            /**
             * Format: uuid
             * @description Identificador público (UUID).
             */
            id: string;
            /**
             * Format: date-time
             * @description Publicação, em UTC com três casas de milissegundos.
             */
            publicadaEm: string;
            /**
             * Format: int32
             * @description Quantidade de questões da prova.
             */
            quantidadeQuestoes: number;
            /**
             * Format: int32
             * @description Semestre (1 ou 2), ou nulo se não informado.
             */
            semestre: number | null;
            /** @description Título da prova. */
            titulo: string;
        };
        /** @description Dados de uma prova. Campos de saída (id, status, datas) enviados no corpo são ignorados. */
        ProvaRequest: {
            /**
             * Format: int32
             * @description Ano da prova, opcional, de 2000 a 2100.
             */
            ano?: number;
            /** @description Banca organizadora, opcional, até 80 caracteres. Em branco vira nula. */
            banca?: string;
            /**
             * Format: int32
             * @description Duração da prova em minutos, de 1 a 600.
             */
            duracaoMinutos: number;
            /** @description Endereço da fonte da prova, opcional: https, até 500 caracteres. Em branco vira nulo. */
            fonteUrl?: string;
            /**
             * Format: int32
             * @description Quantidade de questões da prova, declarada na criação, de 1 a 300.
             */
            quantidadeQuestoes: number;
            /**
             * Format: int32
             * @description Semestre da prova, opcional: 1 ou 2.
             */
            semestre?: number;
            /** @description Título da prova (1 a 150 caracteres, sem espaços nas pontas). */
            titulo: string;
        };
        /** @description Prova. */
        ProvaResponse: {
            /**
             * Format: int32
             * @description Ano, ou nulo se não informado.
             */
            ano: number | null;
            /** @description Banca, ou nulo se não informada. */
            banca: string | null;
            /**
             * Format: date-time
             * @description Criação, em UTC com três casas de milissegundos.
             */
            criadoEm: string;
            /**
             * Format: int32
             * @description Duração em minutos.
             */
            duracaoMinutos: number;
            /** @description Endereço da fonte, ou nulo se não informado. */
            fonteUrl: string | null;
            /**
             * Format: uuid
             * @description Identificador público (UUID).
             */
            id: string;
            /**
             * Format: date-time
             * @description Publicação, em UTC com três casas de milissegundos; nulo enquanto for RASCUNHO.
             */
            publicadaEm: string | null;
            /**
             * Format: int32
             * @description Quantidade de questões declarada na criação.
             */
            quantidadeQuestoes: number;
            /**
             * Format: int64
             * @description Quantas questões já foram cadastradas na prova, contando cada questão uma vez, em qualquer status (não as versões). É 0 na criação. Compare com quantidadeQuestoes, a quantidade declarada.
             */
            questoesCadastradas: number;
            /**
             * Format: int32
             * @description Semestre (1 ou 2), ou nulo se não informado.
             */
            semestre: number | null;
            /**
             * @description RASCUNHO ou PUBLICADA. Toda prova nasce em RASCUNHO.
             * @enum {string}
             */
            status: "RASCUNHO" | "PUBLICADA";
            /** @description Título da prova. */
            titulo: string;
        };
        /** @description Conteúdo completo do rascunho de uma questão. O que for omitido é apagado, inclusive o gabarito. */
        QuestaoAtualizacaoRequest: {
            /** @description Exatamente 5 alternativas, com as letras A a E, cada uma uma vez e em qualquer ordem. */
            alternativas: components["schemas"]["AlternativaRequest"][];
            /**
             * @description Dificuldade opcional: FACIL, MEDIA ou DIFICIL.
             * @enum {string}
             */
            dificuldade?: "FACIL" | "MEDIA" | "DIFICIL";
            /** @description Enunciado, de 1 a 10.000 caracteres. Só as marcações b, u, i, sup, sub e br. */
            enunciado: string;
            /** @description Explicação opcional (até 10.000 caracteres). Em branco ou omitida, é apagada. */
            explicacao?: string;
            /** @description Letra do gabarito (A a E). Opcional no rascunho; OMITIR APAGA o gabarito que estiver gravado. */
            gabarito?: string;
            /**
             * Format: int32
             * @description Grupo do texto de apoio, opcional, a partir de 1.
             */
            grupoApoio?: number;
            /** @description Endereço https da imagem, opcional (até 500 caracteres); o host precisa estar na lista de servidores permitidos. */
            imagemUrl?: string;
            /**
             * Format: int32
             * @description Opcional. Se enviado, tem de ser o número atual da questão; um valor diferente dá 400 (CAMPO_IMUTAVEL).
             */
            numero?: number;
            /**
             * Format: uuid
             * @description Opcional. Se enviado, tem de ser o id público da prova da questão; um valor diferente dá 400 (CAMPO_IMUTAVEL).
             */
            provaId?: string;
            /**
             * Format: uuid
             * @description Id público do subtópico. Se for outro que não o atual, precisa existir, ser do programa da prova e estar ativo.
             */
            subtopicoId: string;
            /** @description Texto de apoio opcional (até 10.000 caracteres). Em branco ou omitido, é apagado. */
            textoApoio?: string;
        };
        /** @description Questão da tentativa, sem gabarito nem explicação. */
        QuestaoDaTentativaResponse: {
            /** @description As cinco alternativas, de A a E. */
            alternativas: components["schemas"]["AlternativaDaTentativaResponse"][];
            enunciado: string;
            /** Format: int32 */
            grupoApoio: number | null;
            imagemUrl: string | null;
            /**
             * Format: int32
             * @description Número da questão na prova.
             */
            ordem: number;
            /**
             * Format: uuid
             * @description Id público da questão.
             */
            questaoId: string;
            textoApoio: string | null;
            /**
             * Format: int32
             * @description Versão fixada no início da tentativa.
             */
            versao: number;
        };
        /** @description Dados de uma questão nova. Campos de saída (id, versao, provaId, status) enviados no corpo são ignorados. */
        QuestaoRequest: {
            /** @description Exatamente 5 alternativas, com as letras A a E, cada uma uma vez e em qualquer ordem. */
            alternativas: components["schemas"]["AlternativaRequest"][];
            /**
             * @description Dificuldade opcional: FACIL, MEDIA ou DIFICIL.
             * @enum {string}
             */
            dificuldade?: "FACIL" | "MEDIA" | "DIFICIL";
            /** @description Enunciado, de 1 a 10.000 caracteres. Só as marcações b, u, i, sup, sub e br. */
            enunciado: string;
            /** @description Explicação opcional (até 10.000 caracteres). Em branco vira nula. */
            explicacao?: string;
            /** @description Letra do gabarito (A a E), opcional no cadastro; obrigatória só para publicar. */
            gabarito?: string;
            /**
             * Format: int32
             * @description Grupo do texto de apoio, opcional, a partir de 1: questões da mesma prova com o mesmo valor compartilham o texto de apoio.
             */
            grupoApoio?: number;
            /** @description Endereço https da imagem, opcional (até 500 caracteres); o host precisa estar na lista de servidores permitidos. */
            imagemUrl?: string;
            /**
             * Format: int32
             * @description Número da questão na prova, de 1 até a quantidadeQuestoes da prova. Único dentro da prova e imutável.
             */
            numero: number;
            /**
             * Format: uuid
             * @description Id público do subtópico. Precisa existir, ser do programa da prova e estar ativo (de matéria ativa).
             */
            subtopicoId: string;
            /** @description Texto de apoio opcional (até 10.000 caracteres). Em branco vira nulo. */
            textoApoio?: string;
        };
        /** @description Questão, na visão do ADMIN. */
        QuestaoResponse: {
            /** @description As 5 alternativas, de A a E. */
            alternativas: components["schemas"]["AlternativaResponse"][];
            /**
             * @description Dificuldade, ou nulo.
             * @enum {string|null}
             */
            dificuldade: "FACIL" | "MEDIA" | "DIFICIL" | null;
            /** @description Enunciado. */
            enunciado: string;
            /** @description Explicação, ou nula. */
            explicacao: string | null;
            /** @description Letra do gabarito, ou nulo se ainda não aplicado. */
            gabarito: string | null;
            /**
             * Format: int32
             * @description Grupo do texto de apoio, ou nulo.
             */
            grupoApoio: number | null;
            /**
             * Format: uuid
             * @description Identificador público da questão (UUID), igual em todas as versões.
             */
            id: string;
            /** @description Endereço da imagem, ou nulo. */
            imagemUrl: string | null;
            /**
             * Format: int32
             * @description Número da questão na prova.
             */
            numero: number;
            /**
             * Format: uuid
             * @description Id público da prova.
             */
            provaId: string;
            /**
             * @description RASCUNHO, PUBLICADA ou ARQUIVADA. Toda questão nasce em RASCUNHO.
             * @enum {string}
             */
            status: "RASCUNHO" | "PUBLICADA" | "ARQUIVADA";
            /**
             * Format: uuid
             * @description Id público do subtópico (da versão).
             */
            subtopicoId: string;
            /** @description Texto de apoio, ou nulo. */
            textoApoio: string | null;
            /**
             * Format: int32
             * @description Número da versão: 1, 2, ...
             */
            versao: number;
        };
        /** @description Refresh token a trocar por um par novo. */
        RefreshRequest: {
            /** @description Refresh token recebido no signin ou no refresh anterior. */
            refreshToken: string;
        };
        /** @description Dados do cadastro de aluno. Campos de saída (id, papel, datas) enviados no corpo são ignorados. */
        RegistroRequest: {
            /** @description Versão dos termos de uso aceita; precisa ser igual à de GET /termos/vigente. */
            aceiteTermosVersao: string;
            /**
             * Format: date
             * @description Data de nascimento (aaaa-mm-dd), no passado (UTC) e a partir de 1900-01-01.
             * @example 2008-05-10
             */
            dataNascimento: string;
            /** @description E-mail em formato válido, só com caracteres ASCII, até 255 caracteres. Vai para minúsculas. */
            email: string;
            /** @description Nome (2 a 100 caracteres, sem espaços nas pontas). */
            nome: string;
            /** @description Senha de 8 a 72 bytes (UTF-8). Só entra; nunca sai. */
            senha: string;
        };
        RespostaDaTentativaResponse: {
            /** @description Letra salva (A a E); nula quando ficou em branco. */
            alternativa: string | null;
            /**
             * Format: uuid
             * @description Mesmo valor de questoes[].questaoId da tentativa.
             */
            questaoId: string;
            /**
             * Format: int64
             * @description Total acumulado na questão, em milissegundos; nulo enquanto nunca foi enviado.
             */
            tempoGastoMs: number | null;
        };
        /** @description Resposta de uma questão. Qualquer outro campo enviado é ignorado. */
        RespostaRequest: {
            /** @description Obrigatória: uma letra de A a E, ou null para deixar em branco. Omitir a chave dá 400. */
            alternativa: string | null;
            /**
             * Format: int64
             * @description Total acumulado na questão, de 0 até a duração da prova em milissegundos. Omitido ou null mantém o salvo.
             */
            tempoGastoMs?: number | null;
        };
        /** @description Resultado de uma tentativa FINALIZADA ou EXPIRADA, com a revisão questão a questão. Não traz o enunciado: combine com o GET da tentativa. */
        ResultadoResponse: {
            /** Format: int32 */
            acertos: number;
            /**
             * Format: int32
             * @description Questões sem resposta ou salvas em branco. acertos + erros + emBranco = total.
             */
            emBranco: number;
            /**
             * Format: int32
             * @description Questões respondidas e erradas; não inclui as em branco.
             */
            erros: number;
            /** @description Uma entrada por questão, na ordem da prova. */
            itens: components["schemas"]["ItemDoResultadoResponse"][];
            /**
             * Format: int32
             * @description Quantidade de acertos (na ETEC, a nota é o número de acertos).
             */
            nota: number;
            /**
             * Format: int32
             * @description Número de questões da tentativa.
             */
            total: number;
        };
        /** @description Credenciais do signin. */
        SigninRequest: {
            /** @description E-mail do cadastro. */
            email: string;
            /** @description Senha. */
            senha: string;
        };
        /** @description Dados para trocar o nome de um subtópico. A matéria não muda: materiaId é opcional e, se vier, tem de ser o atual. */
        SubtopicoAtualizacaoRequest: {
            /**
             * Format: uuid
             * @description Opcional. Se enviado, tem de ser igual ao id público da matéria atual; um valor diferente dá 400 (CAMPO_IMUTAVEL).
             */
            materiaId?: string;
            /** @description Novo nome (2 a 100 caracteres, sem espaços nas pontas). Único dentro da matéria, sem distinguir maiúsculas e acentos. */
            nome: string;
        };
        /** @description Dados para criar um subtópico. Campos de saída (id, ativo, datas) enviados no corpo são ignorados. */
        SubtopicoCriacaoRequest: {
            /**
             * Format: uuid
             * @description Id público (UUID) da matéria do subtópico. Obrigatório; a matéria precisa existir e estar ativa.
             */
            materiaId: string;
            /** @description Nome do subtópico (2 a 100 caracteres, sem espaços nas pontas). Único dentro da matéria, sem distinguir maiúsculas e acentos. */
            nome: string;
        };
        /** @description Subtópico. */
        SubtopicoResponse: {
            /** @description Nasce true; só muda por disable/enable. */
            ativo: boolean;
            /**
             * Format: date-time
             * @description Última alteração, em UTC com três casas de milissegundos.
             */
            atualizadoEm: string;
            /**
             * Format: date-time
             * @description Criação, em UTC com três casas de milissegundos.
             */
            criadoEm: string;
            /**
             * Format: uuid
             * @description Identificador público (UUID).
             */
            id: string;
            /**
             * Format: uuid
             * @description Identificador público (UUID) da matéria do subtópico.
             */
            materiaId: string;
            /** @description Nome do subtópico. */
            nome: string;
        };
        /** @description A tentativa encerrada e a contagem das respostas salvas. Não traz gabarito. */
        TentativaFinalizadaResponse: {
            /** Format: int32 */
            acertos: number;
            /**
             * Format: int32
             * @description Questões sem resposta ou salvas em branco.
             */
            emBranco: number;
            /**
             * Format: int32
             * @description Questões respondidas e erradas; não inclui as em branco.
             */
            erros: number;
            /**
             * Format: date-time
             * @description Fim da tentativa: o instante em que o servidor recebeu o pedido, ou o prazoEm se expirou.
             */
            finalizadaEm: string;
            /**
             * Format: uuid
             * @description Identificador público (UUID).
             */
            id: string;
            /**
             * Format: int32
             * @description Quantidade de acertos (na ETEC, a nota é o número de acertos).
             */
            nota: number;
            /**
             * @description FINALIZADA, ou EXPIRADA quando o pedido chegou depois do prazo mais a tolerância.
             * @enum {string}
             */
            status: "EM_ANDAMENTO" | "FINALIZADA" | "EXPIRADA";
            /**
             * Format: int32
             * @description Número de questões da tentativa.
             */
            total: number;
        };
        /** @description Início de uma tentativa. Qualquer outro campo enviado é ignorado. */
        TentativaRequest: {
            /**
             * Format: uuid
             * @description Id público de uma prova publicada.
             */
            provaId: string;
        };
        /** @description Tentativa do aluno. Nunca traz gabarito nem explicação. */
        TentativaResponse: {
            /**
             * Format: date-time
             * @description Fim da tentativa; nulo enquanto está em andamento.
             */
            finalizadaEm: string | null;
            /**
             * Format: uuid
             * @description Identificador público (UUID).
             */
            id: string;
            /**
             * Format: date-time
             * @description Início, definido pelo servidor, em UTC com três casas de milissegundos.
             */
            iniciadaEm: string;
            /**
             * Format: int32
             * @description Quantidade de acertos; nulo enquanto está em andamento.
             */
            nota: number | null;
            /**
             * Format: date-time
             * @description Fim do prazo, definido pelo servidor: início mais a duração da prova.
             */
            prazoEm: string;
            /**
             * Format: uuid
             * @description Prova da tentativa.
             */
            provaId: string;
            /** @description As questões fixadas no início, na ordem da prova. */
            questoes: components["schemas"]["QuestaoDaTentativaResponse"][];
            /** @description As respostas já salvas. */
            respostas: components["schemas"]["RespostaDaTentativaResponse"][];
            /** @enum {string} */
            status: "EM_ANDAMENTO" | "FINALIZADA" | "EXPIRADA";
            /**
             * Format: int64
             * @description Segundos até o prazoEm, arredondados para baixo e nunca negativos; nulo fora de EM_ANDAMENTO.
             */
            tempoRestanteSegundos: number | null;
        };
        /** @description Resumo de uma tentativa do aluno. Não traz questões, gabarito nem explicação. */
        TentativaResumoResponse: {
            /**
             * Format: int32
             * @description Quantidade de acertos; nulo enquanto está em andamento (o acerto só aparece depois de encerrada).
             */
            acertos: number | null;
            /**
             * Format: date-time
             * @description Fim da tentativa; nulo enquanto está em andamento.
             */
            finalizadaEm: string | null;
            /**
             * Format: uuid
             * @description Identificador público da tentativa (UUID).
             */
            id: string;
            /**
             * Format: date-time
             * @description Início, definido pelo servidor, em UTC com três casas de milissegundos.
             */
            iniciadaEm: string;
            /**
             * Format: int32
             * @description Nota (na ETEC, o número de acertos); nula enquanto está em andamento.
             */
            nota: number | null;
            /**
             * Format: date-time
             * @description Fim do prazo, definido pelo servidor: início mais a duração da prova.
             */
            prazoEm: string;
            /**
             * Format: uuid
             * @description Prova da tentativa.
             */
            provaId: string;
            /** @enum {string} */
            status: "EM_ANDAMENTO" | "FINALIZADA" | "EXPIRADA";
            /** @description Título da prova. */
            tituloDaProva: string;
            /**
             * Format: int32
             * @description Número de questões da tentativa.
             */
            total: number;
        };
        /** @description Termos de uso vigentes. */
        TermosResponse: {
            /** @description Endereço do texto dos termos. */
            url: string;
            /** @description Versão vigente; é o valor de aceiteTermosVersao no cadastro. */
            versao: string;
        };
        /** @description Par de tokens. */
        TokensResponse: {
            /** @description Access token (JWT), enviado em Authorization: Bearer. */
            accessToken: string;
            /**
             * Format: int64
             * @description Validade do access token, em segundos.
             * @example 900
             */
            expiresIn: number;
            /** @description Refresh token (JWT), usado só em POST /auth/refresh. */
            refreshToken: string;
            /**
             * @description Sempre Bearer.
             * @example Bearer
             */
            tokenType: string;
        };
        /** @description Senha atual e nova senha. */
        TrocaDeSenhaRequest: {
            /** @description A nova senha: STUDENT de 8 a 72 bytes; ADMIN de 12 a 72 bytes, sem espaço nas pontas, sem quebra de linha e sem marcador de exemplo. */
            novaSenha?: string;
            /** @description A senha atual do usuário logado. */
            senhaAtual?: string;
        };
        /** @description Usuário. */
        UsuarioResponse: {
            /**
             * Format: date-time
             * @description Criação, em UTC com três casas de milissegundos.
             */
            criadoEm: string;
            /**
             * Format: date
             * @description Data de nascimento (aaaa-mm-dd).
             * @example 2008-05-10
             */
            dataNascimento: string;
            /** @description E-mail, em minúsculas. */
            email: string;
            /**
             * Format: uuid
             * @description Identificador público (UUID).
             */
            id: string;
            /** @description Menor de 18 anos, calculado na leitura. Na fase 1 é só uma marca. */
            menor: boolean;
            /** @description Nome do usuário. */
            nome: string;
            /**
             * @description Papel. O cadastro sempre cria STUDENT.
             * @enum {string}
             */
            papel: "STUDENT" | "GUARDIAN" | "ADMIN";
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    importacao_importar: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ImportacaoRequest"];
            };
        };
        responses: {
            /** @description Lote processado: quantas foram criadas e quantas ignoradas (inclusive quando tudo já existia). */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ImportacaoResponse"];
                };
            };
            /** @description Corpo inválido ou ilegível (erro de tipo ou enum inválido não diz o item); campos em questoes[i].campo (índice a partir de 0); numero repetido no lote; provaId inexistente (campos[provaId]); numero acima da quantidade da prova ou subtópico inexistente. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Não autenticado: sem token, token inválido ou vencido (NAO_AUTENTICADO, TOKEN_INVALIDO). */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sem permissão para esta rota (ACESSO_NEGADO) ou rota negada por padrão. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description PROVA_NAO_EDITAVEL; SUBTOPICO_INATIVO (detalhes.indice e detalhes.numero); QUESTAO_NUMERO_EM_CONFLITO (detalhes.numerosEmConflito com todos, e detalhes.indice e detalhes.numero do primeiro). */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Corpo acima de 2 MiB (CORPO_MUITO_GRANDE): divida o lote. */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    prova_criar: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ProvaRequest"];
            };
        };
        responses: {
            /** @description Prova criada. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ProvaResponse"];
                };
            };
            /** @description Corpo inválido ou ilegível. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Não autenticado: sem token, token inválido ou vencido (NAO_AUTENTICADO, TOKEN_INVALIDO). */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sem permissão para esta rota (ACESSO_NEGADO) ou rota negada por padrão. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Já existe uma prova com essa banca, ano e semestre (PROVA_DUPLICADA). */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    prova_atualizar: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Id público da prova (UUID). */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ProvaRequest"];
            };
        };
        responses: {
            /** @description Prova alterada. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ProvaResponse"];
                };
            };
            /** @description Corpo inválido ou ilegível, ou id malformado. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Não autenticado: sem token, token inválido ou vencido (NAO_AUTENTICADO, TOKEN_INVALIDO). */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sem permissão para esta rota (ACESSO_NEGADO) ou rota negada por padrão. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Prova não encontrada (PROVA_NAO_ENCONTRADA). */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description PROVA_NAO_EDITAVEL (prova que não é rascunho), PROVA_DUPLICADA ou PROVA_COM_QUESTOES_ACIMA_DA_QUANTIDADE (detalhes.maiorNumero). */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    prova_apagar: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Id público da prova (UUID). */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Prova apagada. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Id malformado. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Não autenticado: sem token, token inválido ou vencido (NAO_AUTENTICADO, TOKEN_INVALIDO). */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sem permissão para esta rota (ACESSO_NEGADO) ou rota negada por padrão. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Prova não encontrada (PROVA_NAO_ENCONTRADA). */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description PROVA_NAO_EDITAVEL (não está em rascunho) ou PROVA_COM_QUESTOES_PUBLICADAS (detalhes.numerosPublicados). */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    gabarito_aplicar: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Id público da prova (UUID). */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["GabaritoRequest"];
            };
        };
        responses: {
            /** @description Lote aplicado. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GabaritoResponse"];
                };
            };
            /** @description Corpo inválido ou ilegível, id malformado, número repetido no lote ou número que não existe na prova (campos[itens[i].numero]). */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Não autenticado: sem token, token inválido ou vencido (NAO_AUTENTICADO, TOKEN_INVALIDO). */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sem permissão para esta rota (ACESSO_NEGADO) ou rota negada por padrão. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Prova não encontrada (PROVA_NAO_ENCONTRADA). */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description PROVA_NAO_EDITAVEL (prova que não é rascunho) ou QUESTAO_SEM_RASCUNHO (detalhes.numerosSemRascunho). */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    questao_cadastrar: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Id público da prova (UUID). */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["QuestaoRequest"];
            };
        };
        responses: {
            /** @description O número já tinha a mesma questão: devolve a que está gravada. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["QuestaoResponse"];
                };
            };
            /** @description Questão criada. O Location aponta para GET /admin/questoes/{id}. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["QuestaoResponse"];
                };
            };
            /** @description Corpo inválido ou ilegível, id malformado, número acima da quantidade da prova ou subtópico inexistente (campos[subtopicoId]). */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Não autenticado: sem token, token inválido ou vencido (NAO_AUTENTICADO, TOKEN_INVALIDO). */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sem permissão para esta rota (ACESSO_NEGADO) ou rota negada por padrão. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Prova não encontrada (PROVA_NAO_ENCONTRADA). */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description PROVA_NAO_EDITAVEL (prova que não é rascunho), SUBTOPICO_INATIVO ou QUESTAO_NUMERO_EM_CONFLITO. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    questao_listar: {
        parameters: {
            query?: {
                /** @description Filtro pelo id público da prova (UUID). */
                provaId?: string;
                /** @description Filtro pelo id público do subtópico da versão exibida (UUID). */
                subtopicoId?: string;
                /** @description Filtro pelo status da versão exibida: RASCUNHO ou PUBLICADA. A ARQUIVADA se lê por ?versao=n no GET por id. */
                status?: string;
                /** @description Número da página, a partir de 0. Padrão 0. Negativo ou não numérico dá 400. */
                page?: string;
                /** @description Itens por página. Padrão 20, máximo 50 (valor maior é reduzido a 50). Zero, negativo ou não numérico dá 400. */
                size?: string;
                /** @description Só numero ou numero,asc (o padrão). Qualquer outro valor, inclusive numero,desc, ou mais de um sort, dá 400. */
                sort?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Página de questões, com a mesma questão completa do GET por id. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PaginaResponseQuestaoResponse"];
                };
            };
            /** @description Parâmetro inválido: page, size, sort, provaId, subtopicoId ou status (ARQUIVADA inclusive). */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Não autenticado: sem token, token inválido ou vencido (NAO_AUTENTICADO, TOKEN_INVALIDO). */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sem permissão para esta rota (ACESSO_NEGADO) ou rota negada por padrão. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    questao_buscar: {
        parameters: {
            query?: {
                /** @description Número da versão, a partir de 1. Ausente: o rascunho aberto ou a última publicada. */
                versao?: string;
            };
            header?: never;
            path: {
                /** @description Id público da questão (UUID). */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Questão encontrada. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["QuestaoResponse"];
                };
            };
            /** @description Id malformado ou versao inválida. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Não autenticado: sem token, token inválido ou vencido (NAO_AUTENTICADO, TOKEN_INVALIDO). */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sem permissão para esta rota (ACESSO_NEGADO) ou rota negada por padrão. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Questão ou versão inexistente (QUESTAO_NAO_ENCONTRADA). */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    questao_atualizar: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Id público da questão (UUID). */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["QuestaoAtualizacaoRequest"];
            };
        };
        responses: {
            /** @description Rascunho alterado. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["QuestaoResponse"];
                };
            };
            /** @description Corpo inválido ou ilegível, id malformado, subtópico inexistente ou de outro programa (campos[subtopicoId]), ou CAMPO_IMUTAVEL (numero ou provaId diferentes do atual). */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Não autenticado: sem token, token inválido ou vencido (NAO_AUTENTICADO, TOKEN_INVALIDO). */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sem permissão para esta rota (ACESSO_NEGADO) ou rota negada por padrão. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Questão não encontrada (QUESTAO_NAO_ENCONTRADA). */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description QUESTAO_SEM_RASCUNHO ou SUBTOPICO_INATIVO (só quando o subtópico é trocado). */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    questao_apagar: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Id público da questão (UUID). */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Apagado. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Id malformado. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Não autenticado: sem token, token inválido ou vencido (NAO_AUTENTICADO, TOKEN_INVALIDO). */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sem permissão para esta rota (ACESSO_NEGADO) ou rota negada por padrão. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Questão não encontrada (QUESTAO_NAO_ENCONTRADA), inclusive a já apagada. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description QUESTAO_SEM_RASCUNHO (já publicada e sem rascunho aberto) ou PROVA_NAO_EDITAVEL (nunca publicada numa prova que não está em rascunho). */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    questao_publicar: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Id público da questão (UUID). */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Questão publicada. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["QuestaoResponse"];
                };
            };
            /** @description Id malformado. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Não autenticado: sem token, token inválido ou vencido (NAO_AUTENTICADO, TOKEN_INVALIDO). */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sem permissão para esta rota (ACESSO_NEGADO) ou rota negada por padrão. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Questão não encontrada (QUESTAO_NAO_ENCONTRADA). */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description PROVA_NAO_PUBLICADA, QUESTAO_SEM_RASCUNHO ou QUESTAO_COM_PENDENCIAS (detalhes.questoesPendentes). */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    questao_criarVersao: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Id público da questão (UUID). */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Versão criada. O Location aponta para GET /admin/questoes/{id}, que passa a mostrar o rascunho. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["QuestaoResponse"];
                };
            };
            /** @description Id malformado. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Não autenticado: sem token, token inválido ou vencido (NAO_AUTENTICADO, TOKEN_INVALIDO). */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sem permissão para esta rota (ACESSO_NEGADO) ou rota negada por padrão. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Questão não encontrada (QUESTAO_NAO_ENCONTRADA). */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description QUESTAO_COM_RASCUNHO (já há rascunho aberto) ou CONFLITO (não há versão publicada para copiar). */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    auth_logout: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RefreshRequest"];
            };
        };
        responses: {
            /** @description Sessão encerrada (ou nada a encerrar). */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Refresh token ausente, nulo ou que não é texto. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Limite de tentativas excedido (LIMITE_EXCEDIDO). Espere o tempo do cabeçalho Retry-After (segundos). */
            429: {
                headers: {
                    /** @description Segundos até poder tentar de novo. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    auth_refresh: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RefreshRequest"];
            };
        };
        responses: {
            /** @description Par de tokens novo. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TokensResponse"];
                };
            };
            /** @description Refresh token ausente, nulo ou que não é texto. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Refresh inválido, vencido, revogado (rotação, logout, troca de senha ou reuso), de outro tipo, de versão antiga ou de usuário excluído (TOKEN_INVALIDO). Reapresentar um refresh JÁ ROTACIONADO que a janela não cobre (fora da janela, já reaproveitado, com o refresh seguinte já usado, ou já substituído por um reaproveitamento) revoga todas as sessões do usuário (D49, D134). Se o refresh gerado pela troca foi encerrado de propósito (por exemplo, logout), é só 401, sem revogação em massa. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Limite de tentativas excedido (LIMITE_EXCEDIDO). Espere o tempo do cabeçalho Retry-After (segundos) e tente de novo; o bloqueio expira sozinho. A resposta é a mesma para e-mail existente e inexistente. */
            429: {
                headers: {
                    /** @description Segundos até poder tentar de novo. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    auth_registrar: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RegistroRequest"];
            };
        };
        responses: {
            /** @description Aluno cadastrado. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UsuarioResponse"];
                };
            };
            /** @description Corpo ilegível ou campos inválidos (VALIDACAO_FALHOU, com campos): nome, e-mail (ASCII), senha de 8 a 72 bytes, data de nascimento, termos. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Já existe um usuário com esse e-mail (EMAIL_DUPLICADO). */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Limite de tentativas excedido (LIMITE_EXCEDIDO). Espere o tempo do cabeçalho Retry-After (segundos) e tente de novo; o bloqueio expira sozinho. A resposta é a mesma para e-mail existente e inexistente. */
            429: {
                headers: {
                    /** @description Segundos até poder tentar de novo. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    auth_signin: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SigninRequest"];
            };
        };
        responses: {
            /** @description Par de tokens. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TokensResponse"];
                };
            };
            /** @description E-mail ou senha ausente, nulo ou que não é texto. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description E-mail ou senha inválidos (CREDENCIAIS_INVALIDAS). */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Limite de tentativas excedido (LIMITE_EXCEDIDO). Espere o tempo do cabeçalho Retry-After (segundos) e tente de novo; o bloqueio expira sozinho. A resposta é a mesma para e-mail existente e inexistente. */
            429: {
                headers: {
                    /** @description Segundos até poder tentar de novo. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    materia_listar: {
        parameters: {
            query?: {
                /** @description Filtro por nome: contém o texto, sem distinguir maiúsculas e acentos. Os caracteres % e _ valem como texto. */
                nome?: string;
                /** @description Filtro por estado: true ou false. Ausente devolve todas. */
                ativo?: string;
                /** @description Número da página, a partir de 0. Padrão 0. Negativo ou não numérico dá 400. */
                page?: string;
                /** @description Itens por página. Padrão 20, máximo 50 (valor maior é reduzido a 50). Zero, negativo ou não numérico dá 400. */
                size?: string;
                /** @description Ordenação no formato campo,direção (asc ou desc). Campos aceitos: nome e criadoEm (o nome do campo diferencia maiúsculas). Padrão: nome,asc. Um único sort por pedido: mais de um dá 400, e qualquer outro valor também. */
                sort?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Página de matérias. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PaginaResponseMateriaResponse"];
                };
            };
            /** @description Parâmetro inválido: page, size, sort ou ativo. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Não autenticado: sem token, token inválido ou vencido (NAO_AUTENTICADO, TOKEN_INVALIDO). */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sem permissão para esta rota (ACESSO_NEGADO) ou rota negada por padrão. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    materia_criar: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MateriaRequest"];
            };
        };
        responses: {
            /** @description Matéria criada. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MateriaResponse"];
                };
            };
            /** @description Corpo inválido ou ilegível. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Não autenticado: sem token, token inválido ou vencido (NAO_AUTENTICADO, TOKEN_INVALIDO). */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sem permissão para esta rota (ACESSO_NEGADO) ou rota negada por padrão. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Já existe uma matéria com esse nome (MATERIA_NOME_DUPLICADO). */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    materia_buscar: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Id público da matéria (UUID). */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Matéria encontrada. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MateriaResponse"];
                };
            };
            /** @description Id malformado. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Não autenticado: sem token, token inválido ou vencido (NAO_AUTENTICADO, TOKEN_INVALIDO). */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sem permissão para esta rota (ACESSO_NEGADO) ou rota negada por padrão. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Matéria não encontrada (MATERIA_NAO_ENCONTRADA). */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    materia_atualizar: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Id público da matéria (UUID). */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MateriaRequest"];
            };
        };
        responses: {
            /** @description Matéria atualizada. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MateriaResponse"];
                };
            };
            /** @description Id malformado, corpo inválido ou ilegível. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Não autenticado: sem token, token inválido ou vencido (NAO_AUTENTICADO, TOKEN_INVALIDO). */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sem permissão para esta rota (ACESSO_NEGADO) ou rota negada por padrão. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Matéria não encontrada (MATERIA_NAO_ENCONTRADA). */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Outra matéria já tem esse nome (MATERIA_NOME_DUPLICADO). */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    materia_apagar: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Id público da matéria (UUID). */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Matéria apagada. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Id malformado. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Não autenticado: sem token, token inválido ou vencido (NAO_AUTENTICADO, TOKEN_INVALIDO). */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sem permissão para esta rota (ACESSO_NEGADO) ou rota negada por padrão. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Matéria não encontrada (MATERIA_NAO_ENCONTRADA). */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description A matéria tem subtópicos, ativos ou não (MATERIA_COM_SUBTOPICOS). */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    materia_desativar: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Id público da matéria (UUID). */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Matéria desativada. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MateriaResponse"];
                };
            };
            /** @description Id malformado. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Não autenticado: sem token, token inválido ou vencido (NAO_AUTENTICADO, TOKEN_INVALIDO). */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sem permissão para esta rota (ACESSO_NEGADO) ou rota negada por padrão. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Matéria não encontrada (MATERIA_NAO_ENCONTRADA). */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    materia_ativar: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Id público da matéria (UUID). */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Matéria ativada. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MateriaResponse"];
                };
            };
            /** @description Id malformado. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Não autenticado: sem token, token inválido ou vencido (NAO_AUTENTICADO, TOKEN_INVALIDO). */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sem permissão para esta rota (ACESSO_NEGADO) ou rota negada por padrão. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Matéria não encontrada (MATERIA_NAO_ENCONTRADA). */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    me_me: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Usuário logado. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UsuarioResponse"];
                };
            };
            /** @description Sem token válido (NAO_AUTENTICADO). */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sem permissão para esta rota (ACESSO_NEGADO) ou rota negada por padrão. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    senha_trocar: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TrocaDeSenhaRequest"];
            };
        };
        responses: {
            /** @description Senha trocada; todas as sessões encerradas. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Corpo ilegível; campo ausente ou nova senha fora da política, ou igual à atual (VALIDACAO_FALHOU, com campos); ou senha atual incorreta (SENHA_ATUAL_INCORRETA). */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sem token válido (NAO_AUTENTICADO). */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description GUARDIAN não tem permissão (ACESSO_NEGADO). */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Erros demais da senha atual (LIMITE_EXCEDIDO). Espere o tempo do cabeçalho Retry-After (segundos). */
            429: {
                headers: {
                    /** @description Segundos até poder tentar de novo. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    prova_listar: {
        parameters: {
            query?: {
                /** @description Filtro por ano, de 2000 a 2100. */
                ano?: string;
                /** @description Filtro por semestre: 1 ou 2. */
                semestre?: string;
                /** @description Só ADMIN. Filtro por status: RASCUNHO ou PUBLICADA (maiúsculas). Enviado pelo aluno, dá 400. */
                status?: string;
                /** @description Número da página, a partir de 0. Padrão 0. Negativo ou não numérico dá 400. */
                page?: string;
                /** @description Itens por página. Padrão 20, máximo 50 (valor maior é reduzido a 50). Zero, negativo ou não numérico dá 400. */
                size?: string;
                /** @description Ordenação no formato campo,direção (asc ou desc). Campos aceitos: ano e semestre (o nome do campo diferencia maiúsculas). Padrão: ano,desc. Sem direção vale asc (intencional, D102). Um único sort por pedido: mais de um dá 400, e qualquer outro valor também. */
                sort?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Página de provas. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PaginaResponseProvaDeLeitura"];
                };
            };
            /** @description Parâmetro inválido: page, size, sort, ano, semestre ou status (o aluno não pode enviar status). */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Não autenticado: sem token, token inválido ou vencido (NAO_AUTENTICADO, TOKEN_INVALIDO). */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sem permissão para esta rota (ACESSO_NEGADO) ou rota negada por padrão. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    prova_buscar: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Id público da prova (UUID). */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Prova encontrada. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ProvaDeLeitura"];
                };
            };
            /** @description Id malformado. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Não autenticado: sem token, token inválido ou vencido (NAO_AUTENTICADO, TOKEN_INVALIDO). */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sem permissão para esta rota (ACESSO_NEGADO) ou rota negada por padrão. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Prova não encontrada (PROVA_NAO_ENCONTRADA). */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    prova_publicar: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Id público da prova (UUID). */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Prova publicada, com publicadaEm preenchido. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ProvaResponse"];
                };
            };
            /** @description Id malformado. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Não autenticado: sem token, token inválido ou vencido (NAO_AUTENTICADO, TOKEN_INVALIDO). */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sem permissão para esta rota (ACESSO_NEGADO) ou rota negada por padrão. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Prova não encontrada (PROVA_NAO_ENCONTRADA). */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description PROVA_NAO_EDITAVEL (não é rascunho, inclusive a já publicada) ou PROVA_COM_QUESTOES_PENDENTES (detalhes.questoesPendentes). */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    subtopico_listar: {
        parameters: {
            query?: {
                /** @description Filtro por matéria: id público (UUID). Um id sem matéria correspondente devolve lista vazia; malformado dá 400. */
                materiaId?: string;
                /** @description Filtro por nome: contém o texto, sem distinguir maiúsculas e acentos. Os caracteres % e _ valem como texto. Em branco equivale a filtro ausente. */
                nome?: string;
                /** @description Filtro por estado: true ou false, em qualquer caixa. Ausente devolve todos. */
                ativo?: string;
                /** @description Número da página, a partir de 0. Padrão 0. Negativo ou não numérico dá 400. */
                page?: string;
                /** @description Itens por página. Padrão 20, máximo 50 (valor maior é reduzido a 50). Zero, negativo ou não numérico dá 400. */
                size?: string;
                /** @description Ordenação no formato campo,direção (asc ou desc). Campos aceitos: nome e criadoEm (o nome do campo diferencia maiúsculas). Padrão: nome,asc. Um único sort por pedido: mais de um dá 400, e qualquer outro valor também. */
                sort?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Página de subtópicos. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PaginaResponseSubtopicoResponse"];
                };
            };
            /** @description Parâmetro inválido: materiaId, ativo, page, size ou sort. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Não autenticado: sem token, token inválido ou vencido (NAO_AUTENTICADO, TOKEN_INVALIDO). */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sem permissão para esta rota (ACESSO_NEGADO) ou rota negada por padrão. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    subtopico_criar: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SubtopicoCriacaoRequest"];
            };
        };
        responses: {
            /** @description Subtópico criado. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SubtopicoResponse"];
                };
            };
            /** @description Corpo inválido ou ilegível, ou matéria inexistente (materiaId). */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Não autenticado: sem token, token inválido ou vencido (NAO_AUTENTICADO, TOKEN_INVALIDO). */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sem permissão para esta rota (ACESSO_NEGADO) ou rota negada por padrão. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Já existe um subtópico com esse nome na matéria (SUBTOPICO_NOME_DUPLICADO) ou a matéria está desativada (MATERIA_INATIVA). */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    subtopico_buscar: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Id público do subtópico (UUID). */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Subtópico encontrado. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SubtopicoResponse"];
                };
            };
            /** @description Id malformado. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Não autenticado: sem token, token inválido ou vencido (NAO_AUTENTICADO, TOKEN_INVALIDO). */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sem permissão para esta rota (ACESSO_NEGADO) ou rota negada por padrão. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Subtópico não encontrado (SUBTOPICO_NAO_ENCONTRADO). */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    subtopico_atualizar: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Id público do subtópico (UUID). */
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SubtopicoAtualizacaoRequest"];
            };
        };
        responses: {
            /** @description Subtópico atualizado. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SubtopicoResponse"];
                };
            };
            /** @description Id malformado, corpo inválido ou ilegível, ou materiaId diferente do atual (CAMPO_IMUTAVEL). */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Não autenticado: sem token, token inválido ou vencido (NAO_AUTENTICADO, TOKEN_INVALIDO). */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sem permissão para esta rota (ACESSO_NEGADO) ou rota negada por padrão. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Subtópico não encontrado (SUBTOPICO_NAO_ENCONTRADO). */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Outro subtópico da mesma matéria já tem esse nome (SUBTOPICO_NOME_DUPLICADO). */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    subtopico_apagar: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Id público do subtópico (UUID). */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Subtópico apagado. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Id malformado. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Não autenticado: sem token, token inválido ou vencido (NAO_AUTENTICADO, TOKEN_INVALIDO). */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sem permissão para esta rota (ACESSO_NEGADO) ou rota negada por padrão. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Subtópico não encontrado (SUBTOPICO_NAO_ENCONTRADO). */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description O subtópico tem questões, em qualquer estado (SUBTOPICO_COM_QUESTOES). */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    subtopico_desativar: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Id público do subtópico (UUID). */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Subtópico desativado. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SubtopicoResponse"];
                };
            };
            /** @description Id malformado. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Não autenticado: sem token, token inválido ou vencido (NAO_AUTENTICADO, TOKEN_INVALIDO). */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sem permissão para esta rota (ACESSO_NEGADO) ou rota negada por padrão. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Subtópico não encontrado (SUBTOPICO_NAO_ENCONTRADO). */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    subtopico_ativar: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Id público do subtópico (UUID). */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Subtópico ativo. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SubtopicoResponse"];
                };
            };
            /** @description Id malformado. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Não autenticado: sem token, token inválido ou vencido (NAO_AUTENTICADO, TOKEN_INVALIDO). */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sem permissão para esta rota (ACESSO_NEGADO) ou rota negada por padrão. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Subtópico não encontrado (SUBTOPICO_NAO_ENCONTRADO). */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description A ativação de fato ativaria um subtópico inativo e a matéria está desativada (MATERIA_INATIVA). */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    tentativa_listar: {
        parameters: {
            query?: {
                /** @description Filtro por status: EM_ANDAMENTO, FINALIZADA ou EXPIRADA (maiúsculas). Outro valor dá 400. */
                status?: string;
                /** @description Filtro pela prova (UUID). */
                provaId?: string;
                /** @description Número da página, a partir de 0. Padrão 0. Negativo ou não numérico dá 400. */
                page?: string;
                /** @description Itens por página. Padrão 20, máximo 50 (valor maior é reduzido a 50). Zero, negativo ou não numérico dá 400. */
                size?: string;
                /** @description Ordenação no formato campo,direção (asc ou desc). Campo aceito: iniciadaEm (o nome do campo diferencia maiúsculas). Padrão: iniciadaEm,desc. Sem direção vale asc (D64). Um único sort por pedido: mais de um dá 400, e qualquer outro valor também. */
                sort?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Página de resumos de tentativa. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PaginaResponseTentativaResumoResponse"];
                };
            };
            /** @description Parâmetro inválido: page, size, sort, status ou provaId (malformado). provaId de prova inexistente não é erro: dá lista vazia. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Não autenticado: sem token, token inválido ou vencido (NAO_AUTENTICADO, TOKEN_INVALIDO). */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sem permissão para esta rota (ACESSO_NEGADO) ou rota negada por padrão. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    tentativa_iniciar: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TentativaRequest"];
            };
        };
        responses: {
            /** @description Tentativa iniciada. O Location aponta para ela. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TentativaResponse"];
                };
            };
            /** @description Corpo inválido ou ilegível, ou prova inexistente ou não publicada (VALIDACAO_FALHOU em campos[provaId], a mesma resposta para as duas). */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Não autenticado: sem token, token inválido ou vencido (NAO_AUTENTICADO, TOKEN_INVALIDO). */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description ENTITLEMENT_NEGADO: o recurso não está no plano. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description TENTATIVA_EM_ANDAMENTO: já há uma tentativa em andamento nessa prova (detalhes.tentativaId). */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    tentativa_buscar: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Id público da tentativa (UUID). */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description A tentativa. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TentativaResponse"];
                };
            };
            /** @description Id malformado. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Não autenticado: sem token, token inválido ou vencido (NAO_AUTENTICADO, TOKEN_INVALIDO). */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sem permissão para esta rota (ACESSO_NEGADO) ou rota negada por padrão. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description TENTATIVA_NAO_ENCONTRADA. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    tentativa_finalizar: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Id público da tentativa (UUID). */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description A tentativa encerrada (status FINALIZADA ou EXPIRADA) e a contagem. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TentativaFinalizadaResponse"];
                };
            };
            /** @description Id malformado. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Não autenticado: sem token, token inválido ou vencido (NAO_AUTENTICADO, TOKEN_INVALIDO). */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sem permissão para esta rota (ACESSO_NEGADO) ou rota negada por padrão. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description TENTATIVA_NAO_ENCONTRADA (inclusive a de outro aluno). */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    tentativa_responder: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Id público da tentativa (UUID). */
                id: string;
                /** @description Id público da questão (UUID), como em questoes[].questaoId. */
                questaoId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RespostaRequest"];
            };
        };
        responses: {
            /** @description A resposta salva. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RespostaDaTentativaResponse"];
                };
            };
            /** @description Id malformado; corpo ilegível ou de tipo errado; alternativa omitida ou fora de A a E; tempoGastoMs negativo. O tempo acima da duração da prova é conferido depois do 404 e do 409. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Não autenticado: sem token, token inválido ou vencido (NAO_AUTENTICADO, TOKEN_INVALIDO). */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sem permissão para esta rota (ACESSO_NEGADO) ou rota negada por padrão. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description TENTATIVA_NAO_ENCONTRADA (inclusive a de outro aluno) ou QUESTAO_NAO_ENCONTRADA (não é uma questão desta tentativa). */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description TENTATIVA_ENCERRADA, com detalhes.motivo FINALIZADA ou EXPIRADA. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    tentativa_resultado: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Id público da tentativa (UUID). */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description O resultado. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResultadoResponse"];
                };
            };
            /** @description Id malformado. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Não autenticado: sem token, token inválido ou vencido (NAO_AUTENTICADO, TOKEN_INVALIDO). */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Sem permissão para esta rota (ACESSO_NEGADO) ou rota negada por padrão. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description TENTATIVA_NAO_ENCONTRADA (inclusive a de outro aluno). */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description TENTATIVA_EM_ANDAMENTO: ainda não foi finalizada. Nada da prova sai nesta resposta. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description Banco ocupado (RECURSO_OCUPADO): espera de trava estourada ou deadlock, previsto no contrato (D176). Repita o pedido depois de Retry-After segundos (5). */
            503: {
                headers: {
                    /** @description Segundos até repetir o pedido. */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
    termos_vigente: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Termos vigentes. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TermosResponse"];
                };
            };
        };
    };
}
