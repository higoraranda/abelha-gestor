# Entradas e recorrências no Financeiro

**Publicado em produção em 11/12/2026 na Beta Privada web.**

Em **CRM → Financeiro**, registre entradas avulsas, cadastre recorrências e registre gastos. A aba **Entradas** reúne recebíveis de contratos, avulsos e de recorrências. O filtro de período usa o vencimento. O recebido do mês e o fluxo de caixa usam a data do recebimento, enquanto a projeção usa o vencimento e exclui cancelamentos. A ficha e o extrato incluem entradas vinculadas ao cliente. O CSV de recebíveis inclui categoria, observações e vínculo com a recorrência. O JSON exporta também as definições de recorrência.

## Recorrências

- São semanais, a cada 14 dias, mensais, trimestrais, semestrais ou anuais. Vencimentos nos dias 29, 30 e 31 usam o último dia dos meses mais curtos e retomam o dia original nos meses que comportam a data.
- O backend gera o primeiro vencimento e mantém uma projeção de 90 dias. O processo inicia com o servidor e verifica a janela a cada minuto enquanto o Render está ativo. O cursor fica no banco e permite retomar a geração depois de uma parada. A chave única por recorrência e vencimento evita duplicação. Em produção, o fluxo agendado existente chama o backend a cada 15 minutos.
- Edições afetam valores pendentes com vencimento a partir da data da operação. Pausa e cancelamento retiram esses vencimentos da projeção. Reativação retoma a série a partir da data da operação. Recebidos e pendências vencidas são preservados. Para mudar o calendário com uma cobrança futura já recebida, reabra primeiro o recebimento antecipado.
- O MRR agrega contratos ativos e recorrências ativas ainda vigentes. A normalização usa 52, 26, 12, 4, 2 ou 1 ocorrências anuais, divididas por 12. As entradas avulsas ficam fora desse indicador.

## Dados e publicação

`20261210_finance_income.sql` acrescenta `finance_recurrences` e os campos opcionais de origem em `receivables`. Os contratos mantêm o fluxo existente. As entradas avulsas excluídas ficam canceladas no histórico. Se for possível excluir um cliente no CRM, os recebíveis manuais e suas recorrências são desvinculados e preservados.

As rotas usam a organização da sessão, reaproveitam o acesso comercial do Financeiro e verificam `beta.finance` nas contas Beta. As operações do Financeiro pessoal continuam sujeitas ao escopo individual.

Antes da publicação, identifique o artefato candidato, valide o par frontend e backend com a migração em HML e registre a recuperação do banco de produção. Aplique somente a migração pendente em uma transação, confira as constraints e só então libere o backend e o frontend compatíveis. No smoke autenticado, verifique a criação de uma entrada, a baixa, o extrato, o MRR, a recorrência e o isolamento. Aplique a decisão vigente da Beta web registrada no roadmap.

O ensaio automatizado local do frontend compilado usa `backend/scripts/verify-finance-browser.cjs` e Playwright/Chromium locais. Execute as suítes backend e frontend, ESLint, TypeScript e os builds do projeto.

## Verificação do candidato

Em 11/12/2026, a integração isolada sobre `3924935` passou em 95 testes backend, 70 frontend, ESLint, TypeScript e builds de produção. O Chromium autenticado passou em 1440 px no tema claro e 390 px no escuro, incluindo persistência após recarregar. O ensaio no PostgreSQL 18.7 de HML validou a migração, a preservação do saldo existente, os vencimentos de fim de mês e a repetição segura da geração. A transação foi revertida.

## Homologação e publicação

O SHA de aplicação `fab136b109594c94101b3af0bff5cb27dcf0bc74` passou no Preview `dpl_Aob8q38ygTcjpskhc9xro6MejaDP` e no Render HML `dep-dce1voa9lscs73b0ag0g`, com a migração aplicada no Neon HML. Foram 41 verificações HTTPS com Owner e duas contas Beta. O navegador confirmou o registro de entrada e de recorrência, o cancelamento e o isolamento entre sessões. As três contas sintéticas foram desativadas após o teste.

O mesmo SHA entrou na `main` por fast-forward e passou no GitHub Actions. Antes de ativar os deploys produtivos, a migração foi aplicada em transação no Neon. A contagem e o saldo dos recebíveis legados foram conferidos, e as constraints, a função de geração e a visão de MRR foram verificadas. A referência de recuperação `br-misty-dust-acw0pjvd` foi criada a partir da produção e teve a leitura do catálogo e dos recebíveis legados verificada. Expira em 14/12/2026 às 13h de Brasília.

Produção ativa no Vercel `dpl_txd897BfcbTbSU2pstx3hQWUtTsU` e no Render `dep-dce22vvf3r2c739ibkd0`. O build manual da Vercel verificou o objeto Git `fab136b` antes de compilar o frontend. O smoke produtivo foi somente leitura e passou em 11 verificações HTTPS, incluindo saúde direta e via proxy, página de login, rotas privadas sem sessão e bundle do Financeiro. [Financeiro em produção](https://abelha-gestor.vercel.app/?view=finance)
