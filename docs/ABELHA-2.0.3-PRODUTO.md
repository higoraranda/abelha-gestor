# Abelha 2.0.3 — Personal, Admin e acabamento

A etapa parte do commit `29a016a9f5b535172265c6237a9b5870eea9d521` na worktree `codex/abelha-v2`. As telas aproveitam a paleta, tipografia, superfícies, botões, mensagens, componentes de navegação e controles da versão comercial.

## Entrega

| Área | Alterações |
| --- | --- |
| Meu dia | Visão compacta, com data civil de São Paulo, resumo pessoal, atualização diária da fatura, ações frequentes, projetos e alertas associados às concessões vigentes. |
| Projetos pessoais | Visão de projetos, quadro horizontal e detalhe com contexto, próxima ação, bloqueios, marcos e linha do tempo. O quadro de etapas permanece disponível ao Owner, conforme a matriz da Beta. |
| Faturas e metas | Organização em abas, com registro diário, evolução, comparação e progresso baseado no orçamento pessoal persistido. |
| Assinaturas | Recorrências mensais e anuais, próximos vencimentos, edição, pagamentos e histórico. |
| Preferências | Abas para os controles existentes de lembretes, aparência e aplicativo, com notificações quando disponíveis. |
| Admin | Navegação administrativa, superfícies, indicadores disponíveis e diretórios. Mantém os mecanismos de confirmação, concessão, revogação e auditoria do servidor. |
| Autenticação | Login, convite, verificação, recuperação e redefinição usam a mesma composição visual, com mensagens de espera e de retorno. |
| Componentes compartilhados | Busca global com campo agrupado, estados de dados com ícones decorativos e ajustes de quebra de conteúdo em diálogos e avisos. |

## Modelos de dados e segurança

Faturas, metas e recorrências usam os modelos pessoais existentes. As metas representam planejamento mensal de economia, com valor objetivo, valor separado e histórico dos meses registrados. O modelo atual fornece mês de referência e valor acumulado, sem lançamentos individuais de contribuição. A atualização diária continua usando o estado persistido por usuário e o dia civil de São Paulo.

O acabamento usa as rotas e serviços existentes. A separação por organização e usuário, as concessões individuais e a matriz da Beta continuam no backend. O Admin mantém a verificação do titular da plataforma. O manifesto, o worker e os mecanismos de sessão permanecem na base versionada.

## Comparação visual

A galeria considera 1920×1080, 1440×900, 1280×800, 768×1024 e 390×844 em claro e escuro. Para Meu dia, Projetos, finanças e preferências, a galeria cruza as capturas locais com Overview, Projects, Finance e Settings da referência e com o CRM da 2.0.2. Admin e autenticação usam os mesmos princípios de composição. As capturas representam sessões e registros sintéticos.

## Gates

Build e TypeScript dos dois pacotes, ESLint, 69 testes do frontend e 94 do backend. O inventário tem 157 rotas e 1.003 asserções HTTP de autorização, com as mesmas contagens da etapa anterior.

O cenário Chromium usa Express, Auth.js e PGlite descartável. Cobre o fluxo comercial, a Beta, a fatura diária persistida, o Kanban do Owner, o isolamento, as metas, as assinaturas, o foco de retorno da busca global e o convite com OTP e recuperação de senha por caixa sintética. Para reproduzir, compile os dois pacotes e execute `backend/scripts/verify-private-beta-browser.cjs` com `ABELHA_VERIFY_PRODUCT=1` e Playwright configurado. `ABELHA_PRODUCT_CAPTURE_DIRECTORY` habilita as capturas, e `ABELHA_VERIFY_CRM=1` inclui o cenário da 2.0.2.

A homologação HTTPS, a instalação nativa e o aceite do proprietário pertencem à 2.0.4.

## Melhoria futura

Avaliar como integrar o calendário financeiro do CRM à formalização comercial quando o instrumento formalizado fornecer datas, condições e parcelas suficientes para gerar cobranças com segurança. A proposta fica registrada para etapa futura.

