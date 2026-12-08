# Fundação SaaS do Abelha

## CRM 2.0.2

O diretório comercial consulta projetos canônicos vinculados a contratos, calcula progresso pelas tarefas persistidas e pagina o resultado com filtros no servidor. O detalhe consulta marcos e atividades genéricas do próprio projeto. Configurações agrupa mecanismos da sessão, recuperação, avisos, modelos de preço, plano, tema e instalação.

A formalização e a carteira financeira usam modelos distintos. O projeto encaminha à ficha financeira do cliente vinculado. As cobranças e a baixa continuam na agenda financeira do contrato cadastrado no CRM. Métricas de receitas, despesas e conversão usam o mês civil de São Paulo. [Definições e limites](ABELHA-2.0.2-CRM.md).

## Vínculo do orçamento com o Pipeline

A Calculadora aceita contextos autorizados de cliente e Pipeline. O campo pipelineOpportunityId usa a organização da sessão, bloqueia troca de cliente ou associação em um reenvio de rascunho e persiste na coluna existente de quote_proposals. A decisão pública mantém o snapshot. O contrato formalizado pode mover a oportunidade para Ganho e criar o projeto na mesma transação.

## Workspace da 2.0

O shell CRM e Personal preserva os parâmetros de rota de negócio. A barra superior recebe busca, criação e avisos conforme o escopo efetivo. Configurações do CRM consulta a identidade já carregada pela sessão e reaproveita os controles locais de tema, instalação e saída. A Agenda usa a API de lembretes existente para editar e reagendar registros que não são geridos pelo Growth. O resumo de Pipeline usa a API existente somente quando a visão Pipeline está liberada. [Discovery](ABELHA-2-DISCOVERY.md)


## Identidade e autorização

O Auth.js valida a conta, organização, papel e versões de acesso a cada sessão. A suspensão global é separada da suspensão de convidados feita pelo emissor. A reativação exige novo login. O stream SSE revalida a sessão antes dos envios e durante o ping.

O cadastro global usa um vínculo singular entre usuário e organização. O banco exige que o titular seja um proprietário ativo. A API administrativa consulta esse vínculo e cada mutação exige sessão, cabeçalho de origem do app, senha atual, confirmação e motivo. O papel de proprietário de uma organização permite apenas suas operações. O painel recebe metadados administrativos e os fluxos comerciais continuam restritos à organização e ao titular de cada objeto.

## Resolução de acesso

1. Conta e organização ativas, recurso implementado e flags operacionais são requisitos. Uma flag global desligada prevalece. No modo seletivo a organização precisa de permissão. Um bloqueio seletivo também fecha a organização no modo global.
2. A operação exige o papel e o escopo próprios do recurso. Os módulos de convidados continuam governados pelos grants preexistentes. CRM e tarefas da carteira exigem proprietário. Projetos básicos observam o módulo do convidado.
3. Uma revogação manual vigente vence os grants. Uma concessão vigente pode habilitar a funcionalidade e ajustar o limite. O vencimento usa a hora do banco.
4. O titular global recebe acesso premium na própria organização, respeitando os bloqueios e os limites configurados. A indicação de isenção é informativa. O catálogo inclui Free como padrão e Pro com o fluxo comercial avançado.
5. A lista legada concede apenas as capacidades comerciais às organizações sem atribuição persistida. Qualquer plano persistido encerra o fallback para a organização. Incerteza na consulta bloqueia novas operações premium.

`crm.basic`, `projects.basic`, `tasks.basic` e `personal.basic` formam o piso dos planos para os papéis correspondentes. `commercial.calculator` controla a interface avançada e protege no servidor a criação e edição do orçamento associado à proposta, junto com `commercial.proposals`. Uma concessão só de propostas permite editar a apresentação e publicar um orçamento já salvo. `commercial.contracts`, `commercial.project_conversion` e `commercial.prompt_generation` protegem as respectivas operações. O fluxo anterior de orçamento e proposta textual permanece disponível sob as permissões já existentes. Capacidades futuras de Growth e automação estão reservadas com disponibilidade desligada.

## Beta Privada

O convite emitido pelo titular da plataforma grava a classificação da conta. O Auth.js deriva a identidade e o perfil do usuário do banco. A política da beta concede acesso apenas aos métodos e rotas cadastrados, com escopo de organização individual e de usuário nas carteiras pessoais. A suspensão e as exceções reutilizam o Abelha Admin. O catálogo de planos continua atendendo às contas existentes. [Matriz funcional e recuperação](ABELHA-RELATORIO-10.1.md).

## Busca Lead

`prospecting.advanced` protege registro manual, histórico, feedback, qualificação e importação. A migration inicial deixa as flags seletivas habilitadas para a organização do titular global já vinculado. Uma concessão posterior exige flag seletiva e entitlement. A calculadora também exige `commercial.calculator` e um cliente importado na organização da sessão.

`prospecting.local_search`, `prospecting.smart_search`, `prospecting.external_query` e `prospecting.approach` usam o consumo mensal UTC do SaaS. O limite interno por organização é de 30 buscas locais, 20 inteligentes, 90 chamadas externas e 60 rascunhos. Limites administrativos menores prevalecem. Cada etapa externa é reservada antes da saída. O Geoapify tem limite global de 160 chamadas por dia e intervalo mínimo de 250 ms. O Exa tem 240 chamadas por mês, intervalo de 500 ms e até seis páginas por extração. O Overpass mantém seu limite de 100 chamadas por dia e dois segundos entre reservas, com ativação explícita. O registro manual, a pontuação e os rascunhos funcionam sem consumo de IA.

Com chave Geoapify, o backend resolve uma divisa no Brasil e consulta Places dentro dela. Dados armazenados carregam a origem OSM e a atribuição. Para busca inteligente, o Exa ajuda a localizar páginas públicas e recupera o conteúdo das URLs selecionadas. A classificação usa fatos breves de páginas, com data de publicação e vínculo com o domínio cadastrado na fonte. Respostas brutas e trechos da busca ficam fora do CRM. Com as chaves ausentes, as respectivas modalidades permanecem indisponíveis. Chaves ficam no ambiente do backend.

A origem e as evidências ficam no histórico e no candidato associado ao cliente. O navegador envia IDs salvos para importar. As rotas antigas de busca e importação direta retornam HTTP 410. Capturas pendentes e aprovações da integração anterior seguem no fluxo de revisão. URLs manuais são validadas para apresentação e permanecem sem acesso pelo backend. Os fatos registrados pelo usuário mantêm essa procedência na tela.

## Abelha Growth

O Growth trabalha sobre clientes do CRM, oportunidades do Pipeline, lembretes da Agenda e propostas comerciais existentes. A biblioteca, as avaliações e o histórico de operação pertencem ao usuário na organização. No rollout seletivo, o titular persistido recebe acesso se os entitlements de CRM e de Growth permitirem. Cadências e materiais usam as capacidades independentes do catálogo.

O plano de ação é calculado com as etapas, interações recentes, lembretes e propostas registradas, no horário de Brasília. Concluir ou dispensar persiste a decisão até nova atividade relevante. Agendar registra um lembrete por usuário e oportunidade. Cada comando usa um identificador idempotente e grava o efeito comercial na mesma transação.

Diagnósticos e rascunhos são processados localmente. Os fatos vêm do CRM, da atividade comercial e de resultados do Busca Lead vinculados ao cliente. A interface sinaliza as hipóteses e as informações a confirmar. O próprio usuário revisa o conteúdo e registra o resultado do contato.

## Continuidade comercial

O titular pode consultar propostas, versões, contratos, evidências, projetos e prompts já gravados após downgrade. Novas propostas, publicação, distribuição de links, conversão e novos prompts exigem as capacidades correspondentes.

Um link publicado continua exibindo o snapshot durante sua validade enquanto a conta e o recurso estiverem operacionais. A API bloqueia decisões ou ciência quando a capacidade necessária é revogada. O titular da proposta pode retirar o link após downgrade. Uma flag operacional desligada fecha a disponibilidade pública do respectivo recurso. A alteração do plano preserva decisões, documentos e evidências. O token, a expiração e as fronteiras originais de organização e usuário continuam sendo verificados.

## Consumo e administração

Publicações de propostas e gravações de prompts usam uma operação única pela organização e capacidade. O mês de referência é UTC. A gravação do efeito de negócio, do registro idempotente e da quantidade ocorre na mesma transação. Falhas e cancelamentos anteriores ao commit não consomem. Uma repetição devolve a versão ou prompt já gravado, preservando o período original. Chaves explícitas de prompt vinculadas a outro conteúdo são rejeitadas. Um limite esgotado devolve 429. Um limite em branco representa ausência de teto.

O painel mostra cadastros, contas não suspensas, atividade de login dos últimos 30 dias, organizações, distribuição de planos, concessões, integrações configuradas e utilização disponível. O registro de atividade começa com a migration e tem fallback para logins de convidados já registrados. Disponibilidade configurada no WhatsApp ou nas entregas não comprova a conectividade externa. Custos financeiros são indisponíveis.

Alterações administrativas gravam ator, alvo, organização quando aplicável, motivo, horário, correlação e campos auditáveis anteriores e posteriores em uma transação. Registros são protegidos contra atualização e remoção. O catálogo de planos e as concessões ficam separados, permitindo atribuição futura por eventos de assinatura idempotentes. A origem padrão, manual ou importada registra a forma de concessão.

## Habilitação em homologação

1. Confirme projeto, branch, compute, banco `abelha_homologacao`, função de conexão da aplicação e referência recuperável imediatamente anterior. Confira que a migration comercial `20261130_commercial_flow.sql` já está aplicada.
2. Aplique `20261130_saas_foundation.sql` uma vez, em transação, pelo proprietário do schema. Confirme catálogo, constraints, índices e preservação de dados antes de servir o artefato.
3. Verifique os UUIDs da conta de avaliação e da sua organização pelo vínculo do ambiente autorizado. Use `sql/ABELHA-SAAS-BOOTSTRAP-HML.psql` com `owner_user`, `owner_org` e `legacy_orgs`. O script registra o vínculo, importa apenas a lista legada daquele ambiente, preserva atribuições existentes e limita os privilégios da função de aplicação. Retire a variável legada somente depois de comparar a autorização e os fluxos público e privado.
4. Publique o mesmo SHA em frontend Preview e backend HML. Confira o proxy, entre com a conta de avaliação existente e abra **Abelha Admin** na navegação ou em `/admin`. Use organizações sintéticas para conferir alterações e volte ao estado de teste esperado.

Uma regressão de código permite voltar ao artefato anterior, mantendo as tabelas aditivas e restaurando a lista legada validada quando necessário. Uma recuperação de dados é executada em destino separado e exige reconciliar as gravações posteriores ao ponto escolhido. A configuração versionada do Vercel só libera builds automáticos de Preview para este candidato. [Ignorando builds no Vercel](https://vercel.com/docs/project-configuration/vercel-json#ignorecommand)

No candidato do Busca Lead, aplique `20261130_saas_lead_intelligence.sql` depois do vínculo SaaS já existente, somente em homologação autorizada. Verifique as quatro tabelas novas e conceda à função HML as permissões mínimas de leitura e gravação compatíveis com seu papel de runtime. Faça smoke autenticado sem importar dados reais.

A migration incremental `20261201_saas_lead_research.sql` libera a capacidade implementada de busca inteligente, mantendo a flag seletiva e os demais entitlements.
