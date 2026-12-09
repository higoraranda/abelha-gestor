# Abelha 2.0.4 | Homologação final

08/12/2026 · **BLOCKED PARA VALIDAÇÃO FORMAL** · O Preview está disponível para inspeção pelo Owner. O smoke hospedado de controle do Abelha Admin e das ferramentas Growth restritas ao proprietário da plataforma depende da revisão autenticada com o Owner autorizado no HML. A jornada local usou um Owner da plataforma descartável em banco local.

## Candidato e destino

| Componente | Identificação | Ambiente |
| --- | --- | --- |
| Git | `codex/abelha-v2` · `6925a4e0db84d51a9035c85e7562f91c14f30ce4` | Branch publicada com o SHA consolidado |
| Frontend | `dpl_HGVcydGHHCUqjxTJY7JVAehqS4D4` | [Preview Vercel protegido](https://abelha-gestor-132bdy79l-higoraranda-gmailcoms-projects.vercel.app) |
| Backend | `srv-dbr3if3tqb8s73cr2jn0` · `dep-dcbva8utlv9c738ocfs0` | [Render HML](https://abelha-gestor-api-hml.onrender.com) |
| Banco | `br-hidden-night-ace956m0` · `abelha_homologacao` | Neon HML |

Frontend e backend têm o mesmo SHA. O proxy interno da Vercel encaminha `/api/v1/health` ao Render HML. O login em HTTPS com contas criadas exclusivamente no banco de homologação confirmou o destino do backend. O Git confirma `6925a4e` como o commit da 2.0.3, com pai direto `29a016a9f5b535172265c6237a9b5870eea9d521` (experiência comercial 2.0.2). A Beta anterior, `6cb81cdf83d52094cea05d19c536104dfd7c78da`, também é ancestral e permanece como recuperação. A etapa publicou esse commit existente, sem commit adicional de código. Os arquivos de documentação ficam como alterações locais de revisão.

O candidato não adiciona migrations sobre a Beta. O catálogo HML tem 62 tabelas em `public` e inclui as estruturas SaaS, a flag Beta e o vínculo de oportunidade em propostas. Nenhuma migration foi reaplicada nem executada. A leitura de produção confirmou 58 tabelas e a ausência das estruturas de Growth consultadas, de `users.beta_tester` e de `quote_proposals.opportunity_id`. O ramo principal e os deployments produtivos seguiram em `fecf575b624f5055163986410066704f80b6521b` (Vercel `dpl_7kR4pUjQF5gQX82xUSRT4Lp9MghN`, Render `dep-dc7h7j61egvs73bdhhqg`).

## Regressão a partir do SHA limpo

- Builds frontend e backend, TypeScript e ESLint aprovados. Frontend 69/69, backend 94/94. Inventário de 157/157 rotas e 1.003 asserções HTTP de autorização. Contagens iguais à baseline.
- Playwright local com Chromium, Express, Auth.js e PostgreSQL descartável validou cadastro de cliente, oportunidade, drag and drop com persistência, cálculo, publicação, aceite/recusa, contrato, formalização e projeto vinculado. Validou tarefas e marcos, baixa financeira e indicadores, Growth, Busca Lead e Configurações. A baixa foi independente da formalização.
- O mesmo runner validou Meu dia, projetos e Kanban, marcos, metas, assinaturas, preferências, alerta diário em America/Sao_Paulo, refresh e nova sessão. Também cobriu Admin, Beta, convites, cadastro fechado, OTP, recuperação, revogação, links invalidados, exclusão elegível e arquivamento preservando evidência. A caixa de e-mail desse ensaio foi sintética. A entrega real de OTP não foi repetida na rodada.
- O inventário de rotas e a regressão de visibilidade preservam as remoções de Conversas, preços, integrações internas de desenvolvimento, Segundo Cérebro, relatórios e evidências técnicas, geradores de prompts e revisão semanal. O catálogo histórico não sofreu exclusões estruturais.

## Validação em HTTPS

- O Owner descartável criou um cliente e confirmou a leitura após reconexão. Beta A e Beta B receberam 404 no registro do Owner. Beta A recebeu 403 em Pipeline, Growth e Admin, e viu a tela de acesso restrito ao abrir Admin diretamente. A troca Owner → Beta A → Beta B e o logout tiveram revalidação pelo servidor.
- Manifesto com credenciais e worker ativo controlando a página. A auditoria de instalação do Chromium não retornou erros. A tela offline ficou neutra e a sessão foi revalidada ao voltar à rede. O endpoint privado de clientes respondeu com `Cache-Control: no-store`. Cache Storage, Session Storage e IndexedDB ficaram vazios. Local Storage reteve a preferência de tema.
- A atualização na mesma origem saiu do worker `c112ba5080149b3d` (Beta anterior) para `6d120988046c2d10` (candidato). A ação **Atualizar e recarregar** trocou o worker, removeu o cache legado de teste e preservou a sessão. O alias de homologação voltou ao candidato. A instalação nativa fica no checklist manual.
- O Chromium validou no Preview a jornada de cliente e oportunidade, drag and drop persistido, orçamento, publicação, aceite e recusa, contrato, formalização e projeto vinculado. O mesmo projeto abriu em Projetos comerciais com histórico e marcos. Tarefas persistiram entre recargas, a baixa separada de uma cobrança sintética foi confirmada no Neon e o indicador da Visão geral exibiu o recebimento. Agenda semanal, Financeiro e Configurações abriram no Preview. No Personal passaram projetos e Kanban, marcos, metas, assinatura anual, preferências e a fatura diária após refresh e nova sessão. A periodicidade mensal também tem cobertura no conjunto local. Growth, Busca Lead e Admin sob Owner de plataforma requerem o smoke autenticado de HML. O teste não acionou busca paga nem e-mail real.
- As três organizações e as três contas descartáveis foram removidas do Neon HML. A consulta de conferência retornou zero para ambas. Os acessos temporários criados para os testes foram revogados e o alias principal de homologação continua no candidato. Uma requisição sem credenciais recebeu redirecionamento para autenticação nas duas URLs de Preview e o health direto do Render retornou HTTP 200. Os navegadores de teste, o servidor HTTP local e o socket SQL descartável foram encerrados. A cópia temporária foi removida.

## Visual, desempenho e acessibilidade

A galeria local reúne 16 estados de Clientes e Meu dia no Preview em 1440×900, 1280×800, 768×1024 e 390×844, nos dois temas, com links aos módulos fotografados nos checkpoints. As telas checadas não excederam a largura da janela. Na carteira, a busca e os filtros precedem os cartões e a ação de cadastro acompanha o título. A navegação do Abelha permanece na barra lateral e mantém a marca e a paleta próprias. Em 390 px, Meu dia usa duas colunas para os indicadores e empilha as seções abaixo. O Abelha conserva marca, paleta, rótulos e divisão CRM/Personal. A aceitação visual é do proprietário. [Referência Solvik](https://demo.codeandchill.store/solvik/#/overview).

O teste focal no Chromium em viewport 390×844 e com movimento reduzido registrou estes valores de uma única passagem:

| Fluxo | Tempo até o estado observado | GETs da API observados | Caminhos repetidos |
| --- | --- | --- | --- |
| Visão geral | 1.465 ms | 2 | 0 |
| Clientes | 2.412 ms | 5 | 0 |
| Meu dia | 3.014 ms | 7 | 1 |

Nesse recorte o navegador não registrou erros JavaScript, de rede ou de resposta das APIs observadas. O ensaio de teclado abriu a busca global com Enter, moveu o foco ao campo, fechou com Escape e retornou o foco ao disparador. A rodada não mediu Core Web Vitals com Lighthouse nem fez uma auditoria WCAG completa de contraste, layout shift e custo de renderização. O build local do frontend registrou o aviso de depreciação Node DEP0205. Os builds e suítes concluíram.

## Checklist do Owner

1. Abra o [Preview exato do candidato](https://abelha-gestor-132bdy79l-higoraranda-gmailcoms-projects.vercel.app). Entre na Vercel com a conta autorizada no projeto e depois no Abelha com o Owner existente de HML.
2. Confira navegação, densidade, legibilidade, estados vazios, modais, tabelas, gráficos e foco nos temas claro e escuro, incluindo celular.
3. Confira Admin e Growth com o Owner de plataforma. Exercite os filtros e a passagem cliente → oportunidade → proposta → contrato → projeto → baixa com registros sintéticos. Confira Meu dia, uma atualização de fatura e o isolamento da sessão.
4. Em dispositivo autorizado, instale a PWA, abra pelo ícone, teste offline, retome a conexão, saia e verifique a tela neutra.

## Plano de publicação produtiva futura

1. Registrar aceite visual e funcional e confirmar autorização explícita. Manter inscrições e novos convites fechados durante a janela. Revisar roles das contas convidadas e o procedimento para revogar sessões.
2. Inventariar migrations por catálogo. Confirmar a base SaaS e as pré-condições das migrations `20261201_saas_growth.sql` e `20261206_private_beta.sql`. Ensaiar aplicação incremental, dependências e reversibilidade operacional em clone descartável. Fazer backup produtivo, registrar ponto de recuperação e comprovar restauração isolada antes da janela.
3. Versionar e exportar o workflow consolidado da Cloudfy. Preparar a atualização preservando automações de leads, faturas e assinaturas. Ensaiar entradas sintéticas, idempotência, controle de destinos e recuperação. Aplicar somente na janela autorizada, seguindo o contrato versionado.
4. Aplicar somente migrations comprovadamente ausentes. Publicar frontend e backend sincronizados a partir do mesmo SHA e inspecionar a origem de API, banco e health. Verificar login, autorização, isolamento, PWA e fluxos comerciais com smokes aprovados antes de reabrir convites.
5. Se houver regressão, interromper convites e acesso de contas convidadas conforme a matriz, revogar sessões e retornar a um par frontend/backend compatível com o schema e com os controles Beta. O build produtivo 1.x não é fallback seguro para sessões Beta. Validar os bloqueios antes de reabrir tráfego. Uma restauração de dados é a última etapa autorizada se houver dano persistente, com análise de escritas posteriores ao backup.
6. Para recuperação em HML, o par anterior foi preservado (Vercel `dpl_2A3sLj39mDib9Wm3EGWt4DvGewXc`, Render `dep-dcba5a40916s73e96510`). Coordenar o retorno dos dois deployments e refazer os smokes. A 2.0.4 não executou o plano produtivo.
