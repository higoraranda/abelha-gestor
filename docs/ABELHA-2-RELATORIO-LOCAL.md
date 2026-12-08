# Abelha 2.0 — Relatório do checkpoint local

**BLOCKED para aceite integral e homologação.** O checkout da 2.0 contém a fundação visual, a nova navegação, a nova Visão geral, a Agenda e Configurações do CRM. Os testes locais abaixo correspondem a esse recorte.

## Fases

| Fase | Status | Resultado |
| --- | --- | --- |
| A · Discovery | PASS | Oito páginas, cinco viewports, dois temas e interações da demonstração observados em Chromium. Inventário da beta, critérios de migração e limitações de licença documentados. [Discovery](ABELHA-2-DISCOVERY.md) |
| B · Design system e shell | PASS | Lateral do Abelha, troca CRM/Personal, barra superior, atalhos, menu de ferramentas, temas e encaixe responsivo. Validação local nos cinco viewports e dois temas. |
| C · Reconstrução do CRM | BLOCKED | Visão geral, Agenda e núcleo das Configurações implementados e testados localmente. Pipeline, Clientes, Financeiro, Growth, Projetos e os fluxos comerciais ainda requerem reconstrução e comparação por página. A Visão geral ainda requer metas comerciais, conversão, distribuição por etapa, próximas negociações e tarefas. |
| D · Personal e Admin | NOT RUN | O Personal usa a navegação compartilhada. A reformulação das páginas e a validação visual do Admin pendem. |
| E · Integração e qualidade | NOT RUN | O recorte entregue passou pelos gates locais descritos abaixo. Os gates integrados dos demais módulos continuam pendentes. |
| F · Homologação | NOT RUN | Destino e configuração da 2.0 ainda precisam ser confirmados após o aceite técnico. O candidato anterior da beta ficou preservado. |

## Implementação

- **Shell.** As oito áreas primárias do CRM seguem a ordem do fluxo profissional. Ações rápidas e conta ficam no cabeçalho. Calculadora, Propostas e contratos, Busca Lead, Indicadores e exportação ficam no menu Ferramentas. A navegação mantém as URLs anteriores. A região de conteúdo e o menu móvel usam os controles de foco existentes.
- **Sistema visual.** Fundo, bordas, superfícies e foco usam a paleta atual e superfícies translúcidas nas áreas de navegação. O conteúdo é reorganizado em telas estreitas. A tipografia, logotipo e tokens dos temas são do Abelha.
- **Visão geral.** Total recebido no mês pela baixa, montante a receber com vencidos incluídos, carteira e compromissos de hoje. O gráfico usa as baixas e as cobranças pelo vencimento nos seis meses da API financeira. Previsão ponderada e total do Pipeline usam o resumo do backend e aparecem conforme a autorização. Clientes e compromissos levam ao registro correspondente. Erros oferecem nova tentativa.
- **Agenda.** Mês e semana de segunda a domingo, detalhe do dia, edição e drag and drop. Datas civis usam São Paulo. O arraste preserva o horário e a precisão do timestamp. A UI oferece edição por formulário como caminho para teclado e toque. As ações em compromissos do Growth seguem por esse módulo.
- **Configurações.** Identidade da sessão, saída, tema persistido e instalação quando ofertada pelo navegador. As preferências do Personal e o Abelha Admin conservam os fluxos dedicados.
- **Backend e dados.** As consultas e gravações usam as APIs atuais. Nenhuma migration foi criada ou aplicada. Foram atualizadas asserções do verificador de navegador para rotas, rótulos e fluxo de fatura vigentes.

## Validação

| Verificação | Resultado |
| --- | --- |
| Frontend | Build Vite, TypeScript forçado e ESLint aprovados. 69/69 testes. A base tinha 64. Dois testes verificam a navegação principal, agrupamento e atalhos. Três verificam Brasília, limites da semana e precisão do reagendamento. |
| Backend | 93/93 testes da base em checkout temporário limpo, com 156/156 rotas e 998 asserções de autorização. O código de runtime do backend é o mesmo do candidato da beta. |
| CRM e Agenda no navegador | Chromium com backend real em loopback e banco PGlite descartável. Conferidos recebimentos, cobrados e vencidos com registros sintéticos, mudança entre mês e semana, edição e arraste gravados, persistência após recarregar e uso em tela estreita. |
| Acesso e regressões | Chromium verificou busca e avisos, ausência do Pipeline e ferramentas restritas na Beta sem concessão, acesso do Owner ao Admin, Personal e logout. A suíte da beta conferiu URL legada, exclusão de proposta, link público revogado, arquivamento com evidência e fatura diária após nova sessão. |
| Responsividade e temas | Sem largura excedente na Visão geral nos cinco viewports e dois temas. Tema reaparece após recarregar. Conferidos menu e troca de ambiente em 390 px, além da Agenda semanal. |
| PWA | Manifest retornou sucesso, worker local chegou a ativo e logout retornou 401 ao reler clientes. Instalação nativa, atualização entre builds na 2.0 e ciclo completo de reconexão em HTTPS aguardam homologação. |
| Acessibilidade e desempenho | Foram exercitados atalhos de busca, fechamento de diálogo e controles com nomes acessíveis. Auditoria completa de WCAG, leitor de tela e desempenho aguarda os módulos restantes. |

A revisão independente do recorte identificou a soma do total a receber, a composição das chaves de data e a precisão do arraste. Os três pontos foram corrigidos e conferidos novamente.

## Branch e publicação

A worktree da `codex/abelha-v2` parte de `6cb81cdf83d52094cea05d19c536104dfd7c78da`. O checkpoint está no diretório de trabalho. A revisão automática de aprovação rejeitou o comando de commit local do Discovery. O índice ficou sem arquivos preparados. Não há novo SHA da 2.0, deployment ou URL de homologação. As referências dos checkouts anteriores foram preservadas. Esta execução não fez alteração em produção, banco remoto, Vercel, Render ou Cloudfy.

O PostgreSQL em memória, o HTTP local e as instâncias temporárias de Chromium foram encerrados. Os verificadores confirmaram a liberação das portas HTTP e SQL.

## Ponto de retomada

Consolidar Pipeline e Clientes usando os formulários, contratos e permissões do candidato. A primeira jornada a validar é abrir um negócio, precificar, publicar a proposta, registrar a decisão, consultar contrato e projeto e confirmar que a carteira de outra conta não aparece. Em seguida, refazer as páginas de Financeiro, Growth, Projetos, ferramentas comerciais, Personal, Admin e proposta pública. Concluir as comparações responsivas e os gates E2E antes de escolher o destino HML da 2.0.

## Checklist de validação manual do checkpoint

- Abrir CRM e Personal em desktop e celular. Conferir busca por teclado, ferramentas disponíveis para cada perfil e mudança de tema.
- Conferir os valores da Visão geral com uma baixa, uma cobrança a vencer e outra vencida no banco autorizado.
- Criar e editar um compromisso. Alternar mês e semana, arrastar no desktop e editar pelo formulário no celular. Recarregar e conferir o horário.
- Conferir que Growth e Admin seguem disponíveis apenas nos escopos previstos. Sair e confirmar que a área privada pede nova autenticação.
- Após publicar a 2.0 no ambiente autorizado, ensaiar instalação nativa, reconexão, atualização do worker e troca de contas no mesmo dispositivo.

