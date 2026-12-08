# Abelha 2.0.1 — Núcleo comercial

**PASS nos gates locais executados.**

## Entrega

| Área | Alterações |
| --- | --- |
| Pipeline | Quadro de oportunidades abertas e lista de todo o ciclo, pesquisa, filtros e ordenação no servidor. Totais por etapa usam todo o recorte consultado. Criação, edição, encerramento e arraste persistentes, com seletor de etapa por teclado. O detalhe liga cliente, próxima ação, histórico de propostas e Calculadora conforme permissões. |
| Clientes | Diretório em cartões ou lista, busca, ordenação, favoritos e edição. Ficha com abas de contato, relacionamento, agenda, contratos e histórico comercial. A aba de propostas e projetos acompanha vínculos autorizados, com acesso ao registro e ao histórico arquivado. |
| Calculadora | Fluxo de cliente, serviços, pagamento e revisão com resumo fixo. Ao vir da ficha ou Pipeline, carrega o contato existente e, no Pipeline, aproveita o título e o briefing da negociação. Modelos e motor em centavos do Abelha seguem em uso. |
| Propostas e contratos | Carteira com busca, status e arquivo. Detalhe com revisão, versões, contrato, documentos, evidências e projeto. A apresentação pública usa o mesmo documento e os snapshots publicados. |

## Jornada e dados

É possível partir da carteira para criar a oportunidade, precificar, publicar a proposta vinculada e consultar o resultado pelo perfil. O aceite cria o contrato do snapshot. A publicação e formalização da versão revisada registram a evidência externa, encerram a oportunidade vinculada e criam o projeto quando permitido. A recusa fica registrada na proposta e mantém o negócio sem contrato.

O novo parâmetro `pipelineOpportunityId` tem origem distinta do fluxo Growth. A autorização aplica a matriz efetiva no servidor, confere organização, oportunidade aberta e cliente correspondente e impede a troca de origem em reenvio de um rascunho. A Beta precisa da concessão existente para vincular a proposta ou formalizar um contrato que alteraria uma oportunidade. A Calculadora e as propostas independentes permanecem nas entradas já autorizadas. A listagem por cliente filtra antes do limite e preserva organização e usuário.

O vínculo usa a coluna existente da migration `20261201_saas_growth.sql`. A cadeia foi aplicada somente a bancos descartáveis de teste. Não foram criadas migrations nem novas rotas. Foi preservado o fechamento por ganho ou perda. A API atual não oferece exclusão direta de oportunidade.

## Comparação visual

O Pipeline foi conferido com a hierarquia de quadro e lista do Solvik e o diretório com Customers. O Abelha mantém navegação lateral e cores próprias. No mobile, filtros, seleção de visualização e cartões ficam empilhados e colunas do quadro rolam dentro da área de conteúdo. A Calculadora, as propostas públicas e os contratos não têm equivalentes diretos na referência. A composição de revisão e detalhe de documento utilizou os padrões gerais de painel e sumário observados no Solvik. As capturas do Abelha usam registros sintéticos.

## Verificação

- Build, TypeScript e ESLint do frontend. 69/69 testes de frontend e 93/93 de backend.
- 156/156 rotas e 998 asserções HTTP do inventário. As verificações adicionais de agregados, ordenação, vínculo, reenvio e filtros foram acrescentadas ao cenário comercial existente.
- Chromium e PGlite com Auth.js real. O cenário verifica cadastro, edição e exclusão de cliente sem histórico, criação de oportunidade, arraste persistido, cálculo, geração, publicação, aceite e recusa públicos, contrato, conversão, histórico por cliente e isolamento. A suíte da Beta verifica concessão e revogação, exclusão e invalidação de link, arquivamento com evidência e alerta de fatura.
- 56 estados de navegador no Abelha, em desktop, notebook, tablet e celular, nos temas claro e escuro. A verificação usa a largura do documento e análise de capturas. A galeria cruza Pipeline e Clientes com os mesmos viewports do Solvik.
- Service Worker local e ausência de caches da aplicação na verificação de QA. Instalação nativa e homologação remota ficam fora deste recorte.
- Chromium e as portas HTTP e SQL temporárias são encerrados no teste.

## Estado do Git e retomada

A worktree existente `codex/abelha-v2` permanece em `6cb81cdf83d52094cea05d19c536104dfd7c78da`. O checkpoint anterior e as alterações da 2.0.1 ficam no diretório de trabalho. Nenhum commit, push, merge, deploy, publicação ou alteração de serviço remoto foi executado.

A próxima etapa é o Prompt 2.0.2, que abrange Financeiro, Growth, Projetos e a conclusão da Visão geral.
