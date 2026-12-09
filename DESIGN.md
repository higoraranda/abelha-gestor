# Design do Abelha — CRM + Personal

## Lock visual aprovado — 08/12/2026

O proprietário aprovou expressamente o App Shell e a Visão geral da 2.0.5.2. O commit `257a0335a4690ef2f86624bd8878892d4b44a6b0` preserva os cinco arquivos do lock, conferidos pelo manifesto `60fac9e46f38dbb3a84ee9df1cf374951443952831dc9f0de37f1e260dd6ab97`.

A referência interna é a Visão geral aprovada. Preserve cápsula de navegação, marca, trilho, indicadores, proporções, gráficos e hierarquia. Os módulos usam o mesmo ritmo, superfícies e controles. A comparação para regressão visual usa a mesma conta sintética, tema e viewport. Solvik complementa a análise de composição de módulos com implementação própria do Abelha.


## Estados de navegação

Cápsula, trilhos, Admin, abas e seletores de vista usam superfície neutra no hover e preenchimento translúcido em pill quando selecionados. Texto e ícones seguem a cor de leitura do tema. O foco por teclado tem contorno visível. O amarelo institucional continua nas ações primárias e na identidade.

## Abelha 2.0.5

A navegação principal ocupa uma faixa horizontal abaixo da marca e do seletor CRM/Personal. A conta agrupa plano, Admin e saída conforme as concessões existentes. Busca, novo contato, notificações e tema ficam no topo em desktop e na faixa de atalhos inferior em telas estreitas. O módulo ativo permanece enquadrado durante navegação e redimensionamento. Ferramentas comerciais ficam junto à faixa de módulos.

A profundidade usa dois gradientes discretos derivados de âmbar e verde do Abelha sobre o fundo do tema, painéis com variação de opacidade e bordas tênues e controles opacos. `--glass-panel`, `--glass-line`, `--space-grid`, `--space-panel`, `--type-page` e `--type-section` centralizam a composição. Os raios de painel, cartão e controle são 22, 16 e 11 px. Campos mantêm borda própria, foco e alvos de toque. Menus e diálogos usam transições breves e respeitam a preferência por movimento reduzido.

Indicadores em linha, filtros vinculados ao conteúdo e painéis de largura assimétrica dependem dos dados disponíveis. Faturas mostra um vazio compacto, indicadores do ciclo disponível, evolução por leituras, histórico e total por mês de fechamento. Admin tem navegação administrativa própria. Autenticação e proposta pública usam a mesma família de superfícies com composições adequadas a cada fluxo.

A descrição histórica abaixo registra decisões anteriores de navegação e ornamentação. [Comparação e verificações 2.0.5](docs/ABELHA-2.0.5-VISUAL.md)

O tema escuro em grafite e amarelo Abelha é o padrão. O tema claro usa superfícies quentes e dourado escuro para manter o contraste. O conteúdo mantém sua composição e a navegação volta à lateral esquerda.

## Produto e identidade
CRM individual e organização pessoal em ambientes separados, em pt-BR, valores em reais, fuso America/Sao_Paulo. Preservar a marca da abelha e o amarelo. Nada de equipes, metas de vendedores ou decoração empresarial.

O padrão de produto é **Sexy, Simples e Satisfatório**. A interface deve ser visualmente refinada, fácil de entender e fluida no uso, com respostas claras às ações. O Abelha Admin segue Urbanist, os temas e os componentes do CRM e do Personal. A administração tem navegação própria e expõe apenas os metadados necessários à decisão.

Exclusão de projetos: ação secundária destrutiva no detalhe, com o Modal existente e nome exato digitado. O texto deve explicar a remoção definitiva de marcos, decisões, relatórios e avisos vinculados. Bloquear submissão sem confirmação/durante envio, manter o erro no diálogo e voltar à lista somente após204. Consumir os tokens e a classe button-danger-ghost atuais, sem criar nova paleta. Implementação local; validação visual e publicação dependem das etapas de homologação.

## Cores e superfícies
Fonte de verdade executável: `frontend/src/theme.css`, importado por `index.css`. Modelo de propriedade: o CSS mantém os valores; este documento espelha os papéis e explica o uso. `workspace.css` mantém os componentes compartilhados; `personal.css`, carregado por último, mantém somente a composição Personal, consumindo a mesma paleta.

A tabela abaixo descreve a paleta escura. No tema claro, os mesmos papéis usam fundo `#F7F6EF`, superfície `#FFFDF8`, texto `#242721` e dourado `#795500` para ações e foco. A animação da abelha consome os tokens do tema ativo.

| Papel | Token CSS | Valor | Aplicação |
|---|---|---|---|
| Fundo | `--canvas` | `#141719` | Documento, autenticação, área de mensagens |
| Superfície | `--surface` | `#1D2224` | Painéis, navegação, colunas |
| Card interno | `--card-surface` | `#252A2C` | Cards de quadro, modais, cabeçalhos de tabela |
| Borda estrutural | `--line` | `#353B3E` | Separadores e limites de superfície |
| Borda de controle | `--line-strong` | `#69777D` | Campos, seleção e estados interativos |
| Texto principal | `--ink` | `#F5F5F3` | Títulos, dados e conteúdo |
| Texto secundário | `--ink-soft` | `#AAB3B5` | Explicações e metadados |
| Texto discreto | `--ink-faint` | `#9AA5A8` | Placeholders e informações auxiliares |
| Marca / ação | `--accent-yellow` | `#F4D22F` | Botões principais, foco, gráficos, progresso |
| Texto sobre amarelo | `--on-accent` | `#141719` | Botões, seletor de ambiente, link de salto |
| Seleção contida | `--accent-muted` | `#343222` | Navegação ativa, mensagens enviadas, datas selecionadas |
| Contexto secundário | `--context-green` | `#244E42` | Próximos passos e ritual da fatura |
| Texto no verde | `--context-ink` | `#E0ECE5` | Descrições nos painéis contextuais |

- Hierarquia por superfícies sólidas e bordas discretas. Sem fundos luminosos, gradientes decorativos ou sombras coloridas. O brilho suave do carregamento é a única transição de fundo em gradiente.
- Amarelo continua como principal destaque. Verde não representa outra marca nem substitui as ações amarelas. Sucesso e erro usam tons dessaturados com texto/ícone e situação explícita.
- Raio principal `--radius-panel`: 26px; cards internos `--radius-card`: 20px; campos `--radius-control`: 13px; ações/filtros `--radius-pill`: 999px.
- Sombras `--shadow-sm`, `--shadow-panel` e `--shadow-modal` representam elevação. Evitar brilho branco nas bordas e sombra em cada linha de tabela.
- Cor nunca substitui texto de situação ou de erro.

## Tipografia e densidade
Urbanist (`--font-body`) com fallback system-ui para títulos e corpo, preservando a identidade existente. Títulos 30–43px, peso 600, tracking discreto negativo. Texto operacional de 13–14px; metadados de 11–12px. CSS histórico com texto de 7–10px foi elevado para 11px; eventos compactos do calendário mobile usam 10px e detalhe completo no painel do dia. Valores financeiros e tabelas usam números tabulares. Números claros e ações com rótulo útil.

## Navegação e composição
A estrutura do commit `68647ab4d92fccfb288080ad59debc57bb639873` é a referência. A sidebar esquerda tem marca, seletor CRM/Personal, grupos com ícone e texto por seção e destaque visível da tela atual. O CRM inclui Entregas, com quadro e checklist, e mantém as ações de busca, contato, exportação e calculadora externa no rodapé. O Personal usa o mesmo shell e suas próprias seções, incluindo Meu dia, Projetos, Revisão semanal, Faturas e metas, Contas, Preços e Preferências.
A URL guarda o ambiente e o registro. Trocar de ambiente abre a respectiva visão geral e atualiza a central de avisos. A hierarquia dos conteúdos permanece em cada módulo.
Em larguras inferiores a 1024 px, o menu abre pela esquerda com foco contido. A barra compacta mostra ambiente, seção atual, tema e notificações. Escape e seleção fecham o menu e devolvem o foco ao controle de abertura. Cards se reorganizam e quadros e tabelas conservam rolagem interna. O calendário mantém os sete dias e o painel de detalhes.

## Autenticação
O login e a recuperação compartilham o painel direito do mesmo layout. Campos de senha começam ocultos, com botão explícito de mostrar/ocultar e foco visível. A recuperação exibe a mesma instrução de caixa de entrada para todo e-mail válido e não autentica automaticamente após salvar. Nenhuma alteração no formulário em duas etapas do cadastro.

## Padrões reutilizados
- Modal.tsx: Radix, foco preso, Escape, título e restauração de foco.
- DataState.tsx: carregamento, erro com tentativa e vazio com orientação.
- BeeLoader.tsx: inicialização com a arte intacta de `public/bee-mark.png` e flor SVG independente. Voo fechado de 5,2s em wrapper HTML; aguarda health, imagem e verificação da sessão antes do pouso único de aproximadamente 1,2s. Pétalas da frente coincidem com as posteriores e ocultam a abelha por clipping, sem fade do mascote. Consome a paleta compartilhada. A animação inicia automaticamente sem controles de voo; com movimento reduzido, a abelha pulsa levemente no lugar, sem percorrer a tela ou girar.
- useRemote.ts: consultas canceláveis, respostas antigas descartadas e atualização após mutações.
- theme.css: paleta semântica, estados, elevação, scrollbar, raios e adaptadores Tailwind `@theme inline`. Nenhum componente declara sua própria paleta.
- workspace.css: forms, cabeçalhos, cards, tabelas, quadros, filtros, notificações, conversas e impressão.
- Lucide para ícones. Sem uma biblioteca genérica nova.

## Contratos de interação
Quadro/checklist alteram o mesmo registro; seletor fornece alternativa ao arraste. Concluir preserva coluna anterior. Cancelar conversão não envia mutação. Confirmação de contrato é o único momento que cria cobranças e marca ganho. Erros de banco nunca viram dados fictícios.
Feedback de erro em português. Desabilitar ações enquanto salva. Foco visível. Respeitar prefers-reduced-motion. CSV não contém fórmulas executáveis e JSON não contém segredos.

## Fluxo comercial

- Projetos e tarefas usam colunas de largura uniforme, lado a lado. A rolagem horizontal pertence ao quadro e os cartões rolam dentro da coluna. O seletor de situação complementa o arraste e a abertura do cartão dá acesso aos detalhes.
- A calculadora agrupa cliente e projeto, serviços, investimento e revisão. O resumo com valores em reais acompanha o preenchimento. A biblioteca de modelos e o histórico anterior têm entradas próprias.
- A proposta publicada tem composição independente com capa personalizada, navegação de seções, progresso e investimento em destaque. Seções de conteúdo aparecem quando preenchidas. O layout usa Urbanist e tokens do Abelha. A folha de impressão é branca, em A4, com os mesmos dados comerciais e sem controles. A formalização é uma etapa distinta no CRM.

## Estados e acessibilidade visual

- Inputs, selects e pickers herdam o `color-scheme` ativo do documento. O navegador controla o popup e o calendário nativos.
- Botão principal usa texto escuro e estados amarelos hover/pressed. Secundários usam superfícies e bordas; perigo usa texto dessaturado e contexto explícito.
- Foco amarelo visível com offset, inclusive em links, campos e botões somente com ícone. Campo tem borda mais forte que separadores decorativos. Placeholder não substitui rótulo.
- Scrollbars globais visíveis com tokens de trilha/thumb/hover/active e fallback para forced-colors; nenhuma área depende de uma classe opt-in para receber o tema.
- Modais escuros com overlay neutro e Radix existente. `Escape`, foco preso e restauração de foco preservados.
- Progresso e séries principais dos gráficos usam amarelo; projeção usa `--chart-muted`, distinguida também por legenda. Concluídos conservam legibilidade e usam texto/risco, sem opacidade excessiva.
- Extrato escuro na tela. Somente `@media print` usa papel branco/texto escuro para impressão/PDF legível.
- Meta `color-scheme`, `theme-color`, manifesto e background da PWA usam a direção escura; barra de status iOS usa `black-translucent`.

## Evidências visuais

[Guia, capturas e validações do Dark Mode](docs/DARK-MODE.md). Capturas usam apenas registros sintéticos. O teste visual percorre todas as telas, os dois ambientes, login, formulários e estados em desktop/mobile; não comprova entrega física de push ou integração externa.

## Preservação
Regras financeiras, conversas e autenticação publicada permanecem existentes. Acesso sem login somente na prévia local autorizada. As telas inspiradas no Tandem/Fernly usam a mesma linguagem visual do Abelha.
