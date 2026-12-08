# Abelha 2.0 — Discovery e arquitetura de informação

## Base

A branch `codex/abelha-v2` parte do candidato `6cb81cdf83d52094cea05d19c536104dfd7c78da` da Beta Privada. `origin/main` apontava localmente para `fecf575b624f5055163986410066704f80b6521b`. O checkout de origem e o checkout da beta têm alterações locais independentes. Os relatórios 10.2, 10.2.1 e 10.2.2 foram consultados no checkout da beta. O trabalho da 2.0 começa pelo candidato versionado. O Prompt 10.3 segue suspenso.

Nenhuma cópia licenciada do Solvik foi fornecida no anexo nem localizada no projeto. A implementação usa o Cenário B do pedido, com componentes próprios e a demonstração pública como referência de fluxo, densidade e acabamento. A tipografia e a marca são do Abelha. O Solvik comercial usa dados de amostra no navegador e documenta TypeScript, Vite e GSAP. [Demonstração](https://demo.codeandchill.store/solvik/#/overview) · [Página do produto](https://codeandchill.store/templates/solvik)

## Observações do Solvik

A navegação desktop é horizontal e o trilho de ações rápidas fica separado. A 390 × 844, os módulos ocupam uma faixa horizontal rolável e os atalhos aparecem na barra inferior. O tema claro tem superfícies claras translúcidas e o escuro mantém bordas e conteúdo sobre superfícies mais densas. A referência usa Urbanist, com título principal medido em 37,44 px a 1440 e 28 px a 390. A barra superior tem espaçamento de 20 px a 1440 e 12 px a 390. As entradas exibem animação de título, contagem e revelação de cards. As capturas dos estados estáveis aguardaram 1,6 s após a navegação. Navegação e filtros foram operados sobre o conjunto demonstrativo.

Foram registrados estados das oito páginas em 1920 × 1080, 1440 × 900, 1280 × 800, 768 × 1024 e 390 × 844, nos dois temas. Nos 80 estados medidos, a largura do documento não excedeu o viewport. Quadros e tabelas podem ter sua própria rolagem. As evidências ficam no diretório `solvik` do chat, com arquivos por página, viewport e tema e os índices `observacoes*.json`.

| Página | Estrutura e interações observadas | Adaptação para o Abelha |
| --- | --- | --- |
| Overview | Cabeçalho com métricas compactas. Receita por período, negócios em destaque, meta e distribuição por etapa. Agenda e atividade abaixo. Cartões se empilham no celular. A alternância de período, a busca por teclado e o painel de notificações foram operados. | Separar baixa realizada, cobranças por vencimento e previsão ponderada. Usar compromissos e carteira do usuário. |
| Pipeline | Totais, alternância Board/List e colunas por etapa. O detalhe demonstra valor, cliente e ações, com formulário de criação separado. O menu contextual e a mudança de coluna por arraste foram operados. | Reaproveitar etapas, contrato, proposta, negociação e persistência existentes. Remover avatares e controles de equipe do desenho. |
| Customers | Busca e segmentação junto aos controles Grid/Table e ordenação. Cards mostram identificação, contato e indicadores. Foram abertos o perfil, o formulário e uma busca sem resultados. | Usar contatos e relacionamentos da carteira. Unificar contexto comercial com links de cliente para negócios, propostas e entregas. |
| Schedule | Navegação de período, seleção Month/Week, dias com compromissos, categorias e resumo lateral. Foram operados a visão semanal, o formulário de tarefa, o menu pelo teclado e o reagendamento por arraste. | Mostrar compromissos individuais no horário de Brasília com detalhe do dia e edição persistente. |
| Finance | Fluxo de caixa e posição de vencimentos antes da tabela de cobranças. Filtros e ações ficam próximos à listagem. Foram operados o filtro de atraso, um menu de cobrança e a prévia detalhada com ações de pagamento e download. | Usar recebimentos, despesas, baixas e cobranças do Abelha em BRL. |
| Growth | Período selecionável, tendências, fontes e tabelas; relatório prioriza comparações de métricas. Foi operado o recorte de três meses. | Usar indicadores, biblioteca, plano de ação e Busca Lead conforme as capacidades existentes. |
| Projects | Cartões com status, prazo, percentual e próximo passo. O filtro de status e o painel de detalhe com checklist e ações de projeto foram abertos. | Mostrar projetos e tarefas do profissional com vínculos comerciais e quadro persistente. |
| Settings | Painel de perfil, abas de opções e formulário de conta. As abas de aparência e notificações foram abertas. A troca global de tema foi observada nos cinco tamanhos. | Usar os dados da sessão, tema local, instalação e as preferências disponíveis em cada ambiente. |

As mudanças de etapa e data foram feitas nos dados de exemplo, em perfil descartável. Envio, exportação e download foram observados pelos controles disponíveis, sem ensaio de entrega ou de arquivo. A demonstração não foi usada para validar persistência remota.

## Inventário técnico e migração

| Área | Fluxo na base | Direção |
| --- | --- | --- |
| Entrada | Auth.js, cadastro por convite, OTP, recuperação e sessão. `ProtectedRoute` e o bootstrap atual montam o workspace. | Conservar fronteiras e o fluxo de entrada. |
| Visão geral e Financeiro | `/api/v1/crm/overview`, `/api/v1/finance/summary`, recibos e despesas. | Reaproveitar as fontes, distinguir data da baixa e vencimento e tratar estados de erro. |
| Pipeline e Clientes | `/api/v1/crm/opportunities`, `/api/v1/clients`, relacionamentos, notas e contratos. | Reaproveitar seleção por identificador, agrupamento e permissões. Renovar composição, formulários e histórico em etapas próprias. |
| Agenda | `/api/v1/reminders`, vínculos com clientes e acompanhamento do Growth mediado pelo backend. | Alternar mês e semana, editar e reagendar pelo endpoint atual. Acompanhamentos do Growth seguem seu fluxo. |
| Comercial | `/api/v1/quote-models`, `/api/v1/commercial`, `/api/v1/contracts` e rota pública `/proposta`. | Manter precificação, versões de proposta, aceite, exclusão/arquivamento e formalização. |
| Growth e prospecção | `/api/v1/prospecting`, plano, biblioteca e integrações de consumo controlado. | Tornar Busca Lead acessível no contexto da prospecção, preservando a entrada direta para contas que já a usam. |
| Projetos | Entregas e vínculos comerciais em `/api/v1/crm/tasks` e `/api/v1/commercial`. | Organizar navegação em torno do projeto e manter o Kanban e os controles de acesso. |
| Personal e Admin | `/api/v1/personal`, `/api/v1/platform-admin`, rotas e permissões próprias. | Reusar o sistema visual com fronteiras de dados e acesso distintas. Preservar a obrigação diária da fatura pelo dia civil de São Paulo. |
| PWA | Manifest com credenciais, Service Worker sem cache de dados privados, estado de autenticação em memória. | Manter as regras de cache e validar instalação, reconexão e atualização com artefatos isolados. |

A estrutura segue React, TypeScript e Vite no frontend e Express/Auth.js e PostgreSQL no backend. A conta Beta é individual e recebe o conjunto efetivo de permissões do servidor. As estruturas existentes de banco e migrações ficam como base. Uma alteração futura de dados exige evidência de necessidade e migração incremental validada em banco descartável ou homologação autorizada.

## Sequência de implementação

1. App shell compartilhado com navegação lateral, ações no cabeçalho e menu em telas estreitas. Manter `view`, `record`, `space` e os vínculos antigos. Adicionar Configurações apenas com dados e ações disponíveis.
2. Visão geral e Agenda. Usar fontes atuais para indicadores, agenda por dia civil e edição persistente. Comparar as telas e testar acessibilidade e controles de teclado.
3. Pipeline e Clientes. Fechar a jornada oportunidade → orçamento → proposta → contrato → projeto e validar os pontos de entrada cruzados com permissões efetivas.
4. Financeiro, Growth, Projetos e ferramentas comerciais. Renovar composição, filtros e vazios. Validar as operações com dados descartáveis.
5. Personal, Admin e interfaces públicas. Aplicar o sistema visual e validar troca de contas no mesmo navegador, PWA e isolamento. Só preparar publicação após os gates locais e a confirmação do destino HML.

