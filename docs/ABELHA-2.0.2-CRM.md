# Abelha 2.0.2 — Experiência comercial

## Entrega

| Área | Alterações |
| --- | --- |
| Financeiro | Indicadores em reais, fluxo de caixa mensal e gastos pagos por categoria. Abas de cobranças, clientes e gastos com filtros e pesquisa. A ficha financeira reúne saldos, extrato e cobranças. A tela de cobrança registra baixa, edita a data, reabre e leva ao contrato do cliente. |
| Growth | Plano de ação, biblioteca e indicadores em uma navegação. Indicadores realçam atividade e resultados, com período e agrupamento por serviço, nicho ou estratégia. Diagnóstico, abordagem, follow-up, cadência e materiais permanecem nas operações autorizadas. |
| Busca Lead | Critérios e filtros, lista de resultados, seleção, evidências, importação e histórico. Mantém Exa, Geoapify e demais caminhos existentes, com os mesmos limites e concessões. |
| Projetos | Diretório paginado de projetos contratados, com busca, status, progresso, prazo e próxima ação. O detalhe reúne checklist, marcos, histórico genérico e registros vinculados. Quadro e lista de tarefas usam os estados e mutações já existentes. |
| Visão geral | Receita, valores em aberto, evolução, Pipeline, conversão, próximos fechamentos, agenda, tarefas e projetos. A composição se adapta às concessões disponíveis. |
| Configurações | Perfil da sessão, tema local, recuperação de senha, saída, avisos do CRM, modelos de preço, plano e instalação da PWA. Usa mecanismos existentes e exibe as ações disponíveis à sessão. |

## Indicadores

| Indicador | Critério |
| --- | --- |
| Recebido no mês | Soma de cobranças pagas pela data de baixa no mês civil de São Paulo. |
| A vencer e vencido | Cobrança aberta com vencimento de hoje em diante e cobrança aberta com data anterior a hoje, respectivamente. O total a receber é a soma de ambos. |
| Previsto ou cobrado no mês | Montante das cobranças registradas, exceto canceladas, cujo vencimento cai no mês. Inclui parcelas já recebidas, pois mede o compromisso pelo vencimento. O montante previsto da carteira reúne as cobranças registradas de todos os períodos. |
| Despesas e saldo | Despesas pagas agrupadas pela data efetiva do pagamento, inclusive a distribuição por categoria. Saldo do mês é recebido no mês menos gastos pagos no mesmo mês. |
| MRR ativo | Mensalidades positivas dos contratos ativos cujo término de desenvolvimento chegou e cuja vigência ainda inclui a data atual. |
| Pipeline | Oportunidades em etapas abertas, com contagem e valor por etapa. A previsão ponderada soma valor × probabilidade de cada negócio aberto. Próximos fechamentos usam a data esperada a partir de hoje e mostram até quatro registros. |
| Conversão da Visão geral | Ganhas ÷ (ganhas + perdidas) com resultado atual encerrado e data de encerramento no mês civil de São Paulo. Apresenta o denominador e fica indefinida sem negócios encerrados. |
| Indicadores Growth | Usa o período informado. A taxa de resposta divide oportunidades abordadas e respondidas no período pelas abordadas no período. A conversão geral divide ganhos pelos encerramentos do período. A conversão por grupo divide os ganhos entre as oportunidades criadas no período pelo total criado no grupo. Carteira aberta e pendências refletem a situação atual. |
| Execução | Projetos ativos incluem planejamento e andamento. Prazo é o primeiro vencimento pendente. Próxima ação segue prioridade, ordem e dependências. Progresso divide tarefas concluídas pelas tarefas registradas. |

O CRM dispõe de valores e resultados comerciais, com ausência de um modelo persistido de metas. A composição ocupa esse espaço com conversão e execução. As preferências de notificações do CRM usam os avisos existentes e a ação de leitura. Preferências por canal dependem de um modelo que o CRM ainda não oferece.

## Integração e autorização

A jornada parte do cliente e da oportunidade, reutiliza o contexto da Calculadora e chega à proposta, aceite, contrato formalizado, projeto, checklist e quadro. O projeto encaminha pelo cliente vinculado à ficha financeira. A baixa atualiza a cobrança e os indicadores. As cobranças dependem do calendário financeiro do contrato cadastrado no CRM. O instrumento formalizado e o contrato financeiro têm regras próprias de parcelamento e vencimento, e o cenário registra uma cobrança sintética separada vinculada ao mesmo cliente. A proposta formalizada sozinha não estabelece um calendário de recebíveis.

O único endpoint novo é `GET /api/v1/commercial/projects`. A listagem e o detalhe usam organização e titular da sessão. A Beta depende dos entitlements já definidos. O detalhe consulta marcos e eventos genéricos daquele projeto. A Visão geral usa parâmetros opcionais das rotas existentes de tarefas e Pipeline; a consulta de Pipeline depende do acesso à rota. O resumo financeiro adiciona despesas mensais e categorias sem mudança de esquema.

## Comparação visual

Foram usadas capturas da demonstração pública, nos temas claro e escuro, a 1920×1080, 1440×900, 1280×800, 768×1024 e 390×844. As referências são Overview, Finance, Growth, Projects e Settings. A galeria local alterna tela, resolução e tema, com pares e capturas adicionais de Busca Lead, Plano de ação e detalhe de projeto. As telas do Abelha usam dados sintéticos e o sistema visual da 2.0, com navegação e cores próprias.

- Visão geral preserva a leitura por indicadores, gráfico predominante e próximos negócios. O quadro de etapas, a agenda e a execução usam registros do profissional.
- Financeiro preserva indicadores, duas áreas analíticas e operações abaixo. As barras discriminam recebimentos, cobranças por vencimento e despesas. A tabela mantém rolagem interna quando a tela é estreita.
- Growth apresenta a atividade e a conversão por grupo, com acesso ao plano e à biblioteca. A Busca Lead combina pesquisa, resultados e histórico dentro da experiência do Abelha.
- Projetos usa cartões com estado, progresso e próxima ação. O detalhe separa o checklist, os vínculos, os marcos e a atividade.
- Configurações mantém um resumo de perfil junto ao painel de abas. Em tela menor, o conteúdo se empilha e as abas quebram em linhas.

## Validação local

- Build e TypeScript dos dois pacotes, ESLint e 69 testes do frontend. O backend tem 94 testes, um acima da base da 2.0.1 após acrescentar a regressão de agregação de despesas. O cenário comercial existente ganhou verificações do catálogo, do isolamento e do painel.
- Inventário com 157 rotas e 1.003 asserções HTTP. A rota adicional responde pelas cinco asserções acima da base. [Recibo de autorização](ABELHA-EVIDENCIA-ACESSO.json).
- Chromium, Auth.js real, Express e PGlite descartável. A jornada da 2.0.1 cobre o arraste persistido no Pipeline e a recusa pública. A jornada da 2.0.2 cobre a execução do projeto, o registro do recebimento, o contrato do cliente, os indicadores, a importação de lead manual e as configurações. O cenário Beta cobre isolamento, revogação e caminhos independentes.
- A matriz visual da 2.0.2 tem 80 estados. A regressão da 2.0.1 preserva as 56 capturas. Os cenários de navegador conferem excesso de largura do documento, tema, erros de página e ativação segura da PWA. Os testes dos adaptadores de prospecção usam respostas simuladas.
- HML, produção e provedores externos de execução ficaram fora do ambiente desta rodada. A verificação da PWA é local.

## Checkpoint

A base da worktree `codex/abelha-v2` é `6cb81cdf83d52094cea05d19c536104dfd7c78da`. A situação final do checkpoint Git acompanha o fingerprint local ou o SHA registrado na entrega. O aceite do proprietário precede a próxima etapa.

