# Abelha 2.0.5 — reconstrução visual

08/12/2026 · Branch `codex/abelha-v2` · Base `6925a4e0db84d51a9035c85e7562f91c14f30ce4`.

## O que falhou na direção anterior

O Discovery mediu a navegação horizontal da referência e a implementação escolheu uma lateral de 232 px. A barra de 66 px e a lateral deslocavam o eixo útil do conteúdo e preservavam a composição da versão anterior. Os checkpoints verificaram operações, acessos, PWA e overflow. Essas verificações deixavam em aberto hierarquia, densidade, superfície e posicionamento. Em Faturas, título, abas e cadastro ocupavam três faixas antes de um painel vazio de cerca de 288 px com uma segunda ação de cadastro. A comparação mensal ocupava mais cerca de 139 px sem leituras.

## Fundação e telas

O shell coloca marca, CRM/Personal e ações da conta na primeira faixa, módulos na segunda e atalhos embaixo no celular. A posição da aba ativa acompanha o redimensionamento. Admin mantém navegação administrativa própria. `theme.css` usa a paleta existente para superfícies translúcidas e áreas opacas de controles. A escala de espaçamento e tipografia, os raios e a elevação estão descritos no [Design System](../DESIGN.md).

| Tela | Composição nesta rodada | Diferenças intencionais |
| --- | --- | --- |
| Visão geral | Título e métricas alinhados, análise em duas colunas independentes, fechamentos e Agenda juntos. | Recebimentos, gastos, projeção e conversão seguem os períodos e fontes do Abelha. |
| Pipeline | Busca, etapa, ordenação e alternância na faixa do quadro. Colunas usam contagem, total e identidade da etapa. | Estágios, rótulos e operações de movimentação são os do CRM individual. |
| Clientes | Identificação, filtros e ordenação antes da carteira em grade ou lista. | Campos, vínculos e status dependem do cadastro existente. |
| Perfil | Histórico comercial e contratos na região maior, dados e ações na lateral. | O histórico usa propostas e contratos da carteira. |
| Agenda | Calendário dominante, indicadores na faixa do título e detalhe do dia compacto. | Compromissos individuais e horário de Brasília. |
| Financeiro | Indicadores, fluxo e distribuição na primeira área e controles junto à coleção. | Ações registram baixa e despesa pelos fluxos existentes. |
| Growth | Indicadores junto ao título, datas na faixa das visões e análise antes das métricas complementares. | Eventos, funil, plano e grupos correspondem às fontes do Growth. |
| Projetos | Filtros antes da grade, progresso, entregas e próxima ação visíveis no cartão. | Ações operam projetos formalizados e tarefas do titular. |
| Configurações | Perfil compacto, opções agrupadas e painel de conteúdo. | Opções da conta e do dispositivo conforme as concessões existentes. |
| Personal | Meu dia com resumo e próximos passos, projetos com quadro e detalhe, preferências no mesmo sistema. | Faturas, metas e Assinaturas têm dados e ações próprios. |
| Calculadora, Busca Lead, propostas e contratos | Resumo de investimento, critérios junto à coleção e superfícies de documento alinhadas ao CRM. | A apresentação pública mantém a leitura por seção e a saída para impressão. |
| Admin e autenticação | Admin com módulos horizontais. Login, convite, OTP e redefinição compartilham o layout de entrada. | A sessão existente determina os acessos. |

Faturas tem três estados exercitados. A conta sem ciclos recebe uma única ação. O ciclo sem leituras apresenta o primeiro lançamento e só mostra comparação quando outros ciclos têm dados. A partir da segunda leitura, o gráfico mostra a série do ciclo e o histórico permanece disponível na tabela. A atualização bem-sucedida retira o alerta diário pelo fluxo de atualização já existente.

## Evidências e critérios

A galeria compara a demonstração pública, a base 2.0.4 e a reconstrução no navegador. A primeira inspeção usa 1440 × 900. As capturas incluem 1920 × 1080, 1280 × 800, 768 × 1024 e 390 × 844 em tema claro e escuro. Os dois builds locais usam contas, nomes e valores sintéticos e o mesmo roteiro de dados por tela. A demo tem escalas, equipes e registros próprios. As diferenças de densidade remanescentes precisam ser consideradas no aceite.

As superfícies, controles, componentes e ativos foram implementados com o código do Abelha. A demonstração foi observada pela interface pública.

[Evidências comparativas locais](<C:/Users/higor aranda/.codex/visualizations/2026/12/08/01a255a7-42bf-7413-af66-11c80640ab10/galeria-abelha-2.0.5.html>) · [Auditoria da demonstração](<C:/Users/higor aranda/.codex/visualizations/2026/12/08/01a255a7-42bf-7413-af66-11c80640ab10/auditoria-solvik-205.md>) · [Demonstração Solvik](https://demo.codeandchill.store/solvik/#/overview).

## Revisão visual independente

A revisão aprovou o recorte amostrado após as correções de composição. Em Faturas, confirmou o vazio com uma ação, o ciclo futuro sem análise fictícia e o ciclo com três leituras. Os quatro indicadores coincidem com a base usando a mesma fixture. Em mobile, a aba ativa aparece inteira nas telas revistas. Visão geral ganhou uma coluna de agenda e fechamentos. Agenda reduziu o painel sem ocupação, Growth antecipou os gráficos e o perfil priorizou histórico e contratos.

No Pipeline a 1440 × 900, o quadro começa em y343, ante y406 no Abelha anterior e y259 na demonstração. A 390 × 844 começa em y591, ante y493 na demo. A diferença restante inclui filtros, ações e atalhos que o Abelha disponibiliza acima do quadro. O Pipeline sintético tem 17 oportunidades e quatro colunas. A grade de Projetos tem sete cartões e progresso de 0% a 100%, enquanto a demonstração tem dez cartões. Os dois builds locais usam o mesmo roteiro. Os volumes do Solvik são próprios da demonstração.

A matriz conferida em disco tem 90 capturas da referência, 340 do Abelha 2.0.4 e 340 do Abelha 2.0.5. Cada versão do Abelha inclui uma captura adicional da etapa OTP. A imagem mencionada pelo proprietário não veio como arquivo no anexo desta execução. A auditoria usou a captura histórica de Faturas e reproduziu o estado vazio com uma conta descartável.

## Verificação e publicação

- Build de frontend, TypeScript e ESLint aprovados. 69 testes de frontend e 94 de backend passaram. A matriz de acesso verificou 157 rotas e 1.003 asserções HTTP.
- O Chromium integrado aprovou a jornada comercial, o acesso por conta, a Fatura diária entre sessões, a concessão Beta, convites, OTP, redefinição, PWA ativada localmente e limpeza do armazenamento após saída. Os cenários de CRM e comercial verificaram o overflow nos dois temas e nos cinco viewports. O carregamento de rotas e o retorno após falha de um módulo passaram no teste separado.
- A suíte de Admin conferiu Conta, concessão, bloqueio, planos Free/Pro e ausência de chamadas administrativas em conta sem permissão a 1440 e 390 px, nos dois temas. A verificação de seis pares de tokens de cor exclui gradientes e imagens. Nos pares sólidos medidos, todos atingiram 4,5:1 em claro e escuro.
- A auditoria legada de tema escuro chegou ao perfil e parou ao procurar o antigo botão “Contrato”. Seus resultados de contraste e foco integral ficaram incompletos. O roteiro integrado atual verificou a abertura do contrato, retorno de foco da busca e ausência de overflow. A execução avulsa de Personal foi interrompida porque procurou o artefato PWA no diretório errado. As jornadas atuais de fatura, projetos e conta foram exercitadas no roteiro integrado.
- O aceite do proprietário segue pendente. A revisão visual cobre a amostra registrada. A 2.0.5 está em alterações locais sobre o SHA base. O candidato em homologação é o 2.0.4 documentado, no mesmo SHA de frontend e backend. A validação da 2.0.5 foi em loopback e banco descartável.

[Candidato de homologação 2.0.4](ABELHA-2.0.4-HOMOLOGACAO.md)
