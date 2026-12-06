# Abelha | Prompt 10.1 — Beta Privada

**06/12/2026 — NO-GO para o Prompt 10.2.** O checkout recebeu as correções e a matriz da beta. A regressão local aprovou 175 testes e o ensaio Chromium passou. A homologação integrada depende de um SHA publicado, da migration no banco de homologação e do ensaio de cadastro com o provedor de e-mail. A produção ficou fora da execução.

## Diagnóstico e implementação

- **Propostas comerciais.** O fluxo interativo tinha edição, publicação, revogação e aceite, sem ação de exclusão ou arquivamento. O acervo legado da calculadora também carecia dessas ações. A exclusão é lógica e usa o mesmo lock na proposta que o aceite público. A verificação inclui status legado, versões aceitas e contratos vinculados. A proposta excluída sai das listas e os links deixam de aceitar consultas e decisões. O arquivamento preserva o acesso ao histórico, ao documento e às evidências. O processo mantém clientes, projetos, contratos e registros financeiros vinculados. As consultas operacionais do Growth respeitam a exclusão e os indicadores preservam a distinção entre operações históricas e itens ativos. [Armazenamento comercial](../backend/src/services/commercial-store.ts) · [Rotas comerciais](../backend/src/routes/commercial.ts) · [Interface](../frontend/src/pages/CommercialProposalsPage.tsx).
- **Fatura diária.** O tick criava o aviso pelo horário configurado sem consultar se já existia um lançamento do dia. A página Meu dia também exibia o cartão de forma fixa. O backend agora deriva a conclusão de `personal_invoice_entries.recorded_on` para o par organização e usuário, pelo dia civil em `America/Sao_Paulo`. A obrigação existente é diária por conta. A leitura de qualquer ciclo na data vigente a satisfaz. Lançamento histórico, falha ao salvar e descarte do aviso deixam a obrigação pendente. O alerta interno respeita a preferência de horário. O agendamento e o envio de push consultam o registro e compartilham o lock do usuário com a gravação. A chave diária e o upsert existente preservam a consistência. [Consulta do lembrete](../backend/src/services/invoice-reminder.ts) · [Agendamento e push](../backend/src/services/personal-automation.ts) · [Meu dia](../frontend/src/pages/personal/PersonalHome.tsx).
- **Contas e convites.** A infraestrutura anterior criava uma organização por convidado e já tinha fluxo fechado, e-mail verificado por OTP, validade, revogação, consumo único e recuperação de senha. Os convidados legados usavam a área dedicada e os flags antigos. Na beta, os novos convites do titular da plataforma gravam o perfil na emissão. O resgate verificado cria conta individual com esse perfil e a sessão o lê do banco. Convites anteriores e contas legítimas preservam o regime em que foram emitidos. Links continuam compartilhados pelo titular. A entrega do OTP continua no adaptador de e-mail existente. [Convites](../backend/src/services/invites.ts) · [Sessão](../backend/src/auth.config.ts).
- **Abelha Admin.** A administração existente já oferecia diretório, auditoria, bloqueio de conta, flags e exceções por organização. Ela passa a identificar Beta Testers e a mostrar os convites na área de usuários. As exceções são individuais na prática porque cada Beta tem uma organização exclusiva. A revogação é consultada pelo backend para as operações seguintes, inclusive os fluxos públicos de proposta. A tela de preferências continua oferecendo o gerenciamento legado ao Owner. [Admin](../frontend/src/pages/admin/AdminPage.tsx) · [Exceções](../backend/src/routes/platform-admin.ts).

## Matriz aplicada no backend

| Grupo | Entitlements e rotas do candidato |
|---|---|
| Dashboard | `beta.dashboard`, com as dependências da carteira, contratos, agenda e financeiro. `/crm/overview`. |
| CRM e clientes | `crm.basic`. Clientes, relacionamentos e pesquisa autorizada. A exportação inclui apenas coleções liberadas e o backend valida o escopo dos vínculos da agenda. |
| Calculadora | `commercial.calculator`. `/quote-models`, modelos e cálculo. As ferramentas de prompt ficam fora da beta. |
| Propostas e contratos | `commercial.proposals`, `commercial.contracts`, `commercial.project_conversion`. Fluxo interativo e contratos do CRM. |
| Projetos e tarefas | `projects.basic`, `tasks.basic`. Projetos pessoais, marcos com confirmação manual e tarefas comerciais. Relatórios de desenvolvimento e integrações continuam exclusivos do Owner. |
| Agenda | `beta.agenda`. Compromissos e próximas ações da carteira. |
| Financeiro comercial | `beta.finance`. Recebimentos, despesas e visão financeira. |
| Finanças pessoais e metas | `beta.personal_finance`. Ciclos, atualização diária, planejamento e metas. |
| Controle de assinaturas | `beta.subscriptions`. Registro pessoal de contas e assinaturas. |
| Pipeline comercial | `beta.pipeline`. Bloqueado por padrão. Concessão individual pelo Admin libera as rotas correspondentes. |
| Busca Lead, preços, Segundo Cérebro, integrações de desenvolvimento, recursos experimentais e Admin | Fora da matriz Beta. Conversas, Growth, relatórios agregados do Pipeline e geração de prompts também ficam fora. O Segundo Cérebro permanece uma integração existente, sem módulo novo. |

O servidor deriva o contexto da sessão, aplica a política à rota e verifica que a organização Beta tem um único usuário. Rotas futuras exigem inclusão explícita. Operações cruzadas e relacionamentos comerciais usam o escopo da sessão. A interface usa o acesso efetivo para ocultar navegação, atalhos e entradas de plano, mantendo os módulos existentes do Owner. [Guarda HTTP](../backend/src/middleware/beta-access.ts) · [Entitlements](../backend/src/services/saas.ts) · [Navegação](../frontend/src/lib/navigation.ts).

## Gates de verificação

| Gate | Estado | Evidência |
|---|---|---|
| Build e TypeScript do backend e frontend | PASS | `npm run build` em ambos. |
| Lint do frontend | PASS | `npm run lint`. O backend usa compilação TypeScript e não define script próprio de lint. |
| Regressão backend | PASS | 110 executados, 110 aprovados, 0 reprovados. |
| Regressão frontend | PASS | 65 executados, 65 aprovados, 0 reprovados. |
| Isolamento, autorização e convites locais | PASS | 183/183 rotas inventariadas e 1.132 asserções HTTP. A fixture usa Owner, dois Beta Testers e contas legadas, com sessões Auth.js, e-mail sintético e banco descartável. Inclui bloqueios, revogação na mesma sessão, busca/exportação isoladas e fluxos de convite. |
| Propostas e fatura no backend | PASS | Cenários de exclusão e arquivo, evidência preservada, invalidação do link e solicitações simultâneas de exclusão e aceite. Fatura cobre gravação válida, falha, edição histórica, dois registros concorrentes e isolamento por usuário. O ensaio usa PGlite em loopback. |
| Navegador local | PASS | Chromium em 1440 px e 390 px, sessões reais locais. Admin, atalhos e URLs restritas, cancelamento de exclusão, invalidação do link, arquivamento assinado com evidência e fatura em duas sessões. [Runner](../backend/scripts/verify-private-beta-browser.cjs). |
| Migration no banco descartável | PASS | Migration executada durante as suítes e sobre fixtures com dados e contas legadas. |
| Concorrência no PostgreSQL do Neon | NOT RUN | O ensaio local usa um pool de uma conexão. Locks concorrentes entre conexões do PostgreSQL dependem do ensaio integrado. |
| Migration e ensaio integrado no HML | BLOCKED | As quatro colunas da migration 10.1 estão ausentes no catálogo confirmado. O Render e o Vercel têm referências diferentes e anteriores à beta. |
| OTP por e-mail real e PWA no Preview protegido | NOT RUN | Entrega real exige uma caixa autorizada. PWA protegido exige sessão HTTPS de homologação. |

Os números das suítes contam casos automatizados distintos da última rodada. As asserções de rota são internas à suíte backend. Os provedores Exa, Geoapify e Resend são simulados nas verificações que os exercitam. O caminho Beta padrão não chama Exa, Geoapify, Evolution, automações de desenvolvimento ou monitoramento de preços. Os custos residuais são tráfego e processamento da hospedagem, armazenamento e consultas ao Neon e envio de OTP/recuperação no plano já existente. Não houve contratação ou alteração de plano. Uma notificação de sistema já entregue antes da gravação pode permanecer no histórico do dispositivo.

## Git, infraestrutura e recuperação

- Checkout `main` em `fecf575b624f5055163986410066704f80b6521b`. O HEAD remoto foi confirmado no GitHub. Alterações do 10.1 estão no working tree junto com trabalho anterior preservado. Stage vazio, sem stash, commit, push, merge, PR ou nova branch. O SHA informado identifica a base. O candidato 10.1 ainda precisa de um SHA próprio. O SHA-256 dos 68 arquivos alterados ou novos em backend e frontend, incluindo mudanças anteriores presentes no checkout, é `d09f6fcf209900d6e627c1962fcc89b513b88c6475034542801627fed1dd9d7f`. Esse fingerprint identifica o conteúdo local ensaiado.
- Vercel Preview `dpl_7Rx9FWmWuE9XUWceTqvSgyiQhwQi` em `05ffc85a12555a262b9f82c50b0b8e0a0d97d18b`, estado READY, referente ao Prompt 10 Growth. [Preview existente](https://abelha-gestor-3yd4jnzyp-higoraranda-gmailcoms-projects.vercel.app).
- Render HML `srv-dbr3if3tqb8s73cr2jn0`, deploy `dep-dc7gsrui0phs73fdl3vg` em `fecf575`, estado live e auto-deploy desligado. [Render HML](https://dashboard.render.com/web/srv-dbr3if3tqb8s73cr2jn0).
- Neon `abelha_homologacao`, branch `br-hidden-night-ace956m0`. A leitura dirigida confirmou o catálogo SaaS, tabelas de Growth e ausência das colunas 10.1. A migration é aditiva e transacional. Aplicar somente no alvo HML autorizado, uma vez, após confirmar o banco, o catálogo e o SHA. [Migration](../backend/src/db/migrations/20261206_private_beta.sql).
- Para recuperação, manter schema, histórico e dados e retornar frontend e backend ao mesmo SHA anterior. Caso já haja contas Beta emitidas, suspender essas contas antes do rollback do backend, pois a versão anterior aplica as regras de membro legado. Na promoção de homologação, conferir ambos os serviços no SHA candidato antes de emitir convites Beta. A configuração de produção ficou intacta. Chromium, listener HTTP e socket SQL descartáveis foram encerrados e a liberação das portas foi confirmada.

## Checklist do proprietário em homologação

1. Entrar como Owner, conferir todos os ambientes e abrir o Admin.
2. Gerar um convite para caixa autorizada, conferir validade, concluir cadastro com OTP e confirmar a identificação Beta Tester no Admin. Tentar reutilizar ou usar um convite revogado.
3. Entrar como cada Beta e conferir Dashboard, Clientes, Calculadora, Propostas e Contratos, Projetos e Tarefas, Agenda, Financeiro comercial, Finanças pessoais e Metas, e Assinaturas.
4. Confirmar ausência de Pipeline, Busca Lead, Preços, Growth, integrações, recursos experimentais, Admin e plano. Abrir links diretos de módulos restritos. Conceder Pipeline somente a uma conta, revogar e confirmar o bloqueio na mesma sessão.
5. Criar uma proposta de teste com link compartilhado. Cancelar a confirmação e conferir que continua ativa. Excluir e confirmar que a lista e o link público mudaram imediatamente.
6. Arquivar uma proposta assinada de teste. Conferir a lista de arquivadas, aceite, contrato e evidência. Confirmar que a outra conta não pode alterar a proposta.
7. Configurar o horário diário da fatura. Registrar na data vigente e verificar o desaparecimento do alerta após salvar, recarregar e entrar em outra sessão. Confirmar no dia seguinte em horário elegível.
8. Conferir a navegação em tela pequena, tema escuro, instalação e reconexão da PWA do candidato em homologação.

**Próxima etapa.** Revisar as alterações locais e identificar o SHA. Com autorização para o alvo HML, aplicar a migration somente na homologação, alinhar Vercel e Render ao mesmo SHA e concluir os gates de PostgreSQL, OTP e PWA. Em seguida, seguir para o Prompt 10.2. A publicação definitiva pertence ao Prompt 10.3.
