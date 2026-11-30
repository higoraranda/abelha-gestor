# Fundação SaaS do Abelha

## Identidade e autorização

O Auth.js valida a conta, organização, papel e versões de acesso a cada sessão. A suspensão global é separada da suspensão de convidados feita pelo emissor. A reativação exige novo login. O stream SSE revalida a sessão antes dos envios e durante o ping.

O cadastro global usa um vínculo singular entre usuário e organização. O banco exige que o titular seja um proprietário ativo. A API administrativa consulta esse vínculo e cada mutação exige sessão, cabeçalho de origem do app, senha atual, confirmação e motivo. O papel de proprietário de uma organização permite apenas suas operações. O painel recebe metadados administrativos e os fluxos comerciais continuam restritos à organização e ao titular de cada objeto.

## Resolução de acesso

1. Conta e organização ativas, recurso implementado e flags operacionais são requisitos. Uma flag global desligada prevalece. No modo seletivo a organização precisa de permissão. Um bloqueio seletivo também fecha a organização no modo global.
2. A operação exige o papel e o escopo próprios do recurso. Os módulos de convidados continuam governados pelos grants preexistentes. CRM e tarefas da carteira exigem proprietário. Projetos básicos observam o módulo do convidado.
3. Uma revogação manual vigente vence os grants. Uma concessão vigente pode habilitar a funcionalidade e ajustar o limite. O vencimento usa a hora do banco.
4. O titular global recebe acesso premium na própria organização, respeitando os bloqueios e os limites configurados. A indicação de isenção é informativa. O catálogo inclui Free como padrão e Pro com o fluxo comercial avançado.
5. A lista legada concede apenas as capacidades comerciais às organizações sem atribuição persistida. Qualquer plano persistido encerra o fallback para a organização. Incerteza na consulta bloqueia novas operações premium.

`crm.basic`, `projects.basic`, `tasks.basic` e `personal.basic` formam o piso dos planos para os papéis correspondentes. `commercial.calculator` controla a interface avançada e protege no servidor a criação e edição do orçamento associado à proposta, junto com `commercial.proposals`. Uma concessão só de propostas permite editar a apresentação e publicar um orçamento já salvo. `commercial.contracts`, `commercial.project_conversion` e `commercial.prompt_generation` protegem as respectivas operações. O fluxo anterior de orçamento e proposta textual permanece disponível sob as permissões já existentes. Capacidades futuras de prospecção, Growth e automação estão reservadas no catálogo com disponibilidade desligada.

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
