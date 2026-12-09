# Abelha | Verificação de e-mail no cadastro

O cadastro continua exclusivo por convite. Depois de informar nome, e-mail do convite e senha, o convidado solicita um código de seis dígitos. O navegador não recebe o código do servidor: o adaptador o envia para o endereço vinculado ao convite. O banco só cria usuário e organização e marca `email_verified_at` na transação que confirma o código e consome o convite. Contas anteriores continuam funcionando, sem marcar e-mails antigos como verificados retroativamente.

O cadastro reutiliza a mesma estrutura visual do login. No desktop, o painel à esquerda permanece e o código substitui o formulário de cadastro à direita. No celular, o painel do formulário mantém o layout de uma coluna. O visual e as credenciais do login foram preservados, sem adicionar código ao fluxo de entrada.

O e-mail tem o assunto “Seu código de confirmação do Abelha”, cores do Abelha, código destacado, validade e aviso para ignorar envios não solicitados. A versão em texto simples traz as mesmas informações. O modelo não depende de imagens, links ou fontes remotas.

A tela usa um campo nativo para teclado numérico, preenchimento automático compatível e colagem. A confirmação tem rótulo, marca visual verde e animação curta, desativada pela preferência de movimento reduzido. O código vive por até 10 minutos, limitado também pela validade do convite. Reenvio invalida o desafio anterior. Há 60 segundos entre envios, até 5 envios e até 8 erros válidos por convite, inclusive entre reenvios. O banco guarda apenas HMAC do código, nunca o código em claro. O frontend não guarda senha, link de convite ou código em armazenamento persistente.

## Beta Privada com cadastro direto

Defina `ABELHA_INVITE_OTP_REQUIRED=false` exclusivamente no backend do ambiente autorizado. A ausência da variável ou qualquer outro valor exige OTP. O frontend lê o modo em `GET /api/v1/account/register/config`, com `Cache-Control: no-store`. Com o modo direto ativo, o endpoint de envio de código recusa a solicitação e o resgate dispensa as credenciais do Resend.

O modo direto aceita somente convites identificados como Beta e emitidos pelo proprietário de plataforma vigente. O titular emite e revoga os convites no Abelha Admin e copia o link para compartilhamento individual. O link transporta o token no fragmento, que a tela remove do endereço e guarda em memória. No Vercel, a rota de cadastro usa `Referrer-Policy: no-referrer` e `Cache-Control: no-store`. Não guarde links, tokens, senhas ou códigos em logs, analytics ou relatórios.

O backend confere o e-mail normalizado, o hash do token, o estado e a validade do convite. A transação bloqueia a linha do convite, cria a organização e a conta `member` com perfil Beta, associa a conta ao convite consumido e limpa o desafio anterior. `email_verified_at` fica nulo. O hash da senha continua usando bcrypt com custo 12. O índice único de e-mail protege contas preexistentes. O resgate direto usa a tabela de limites compartilhados, com 60 tentativas por minuto para o serviço e 8 por token em janelas de 10 minutos. A identidade do limite é derivada por HMAC com `ABELHA_AUTH_RATE_SECRET` ou, na ausência, `AUTH_SECRET`. O limite do modo direto vale mesmo quando os demais limites compartilhados estão desativados.

Confirme no ambiente de destino a existência de `auth_rate_buckets`, do vínculo administrativo do resgate e das colunas Beta das migrations já versionadas. Esta versão não adiciona migration. Em HML, valide a descoberta do modo, o resgate direto, as recusas, a concorrência, o perfil Beta, o isolamento e a recuperação de contas elegíveis. Publique frontend e backend no mesmo SHA. O fluxo OTP deve passar separadamente com entrega controlada.

## Reativação e verificação posterior

1. Configure um remetente apto a entregar a destinatários externos no Resend e valide a entrega a uma caixa de teste autorizada em HML.
2. Remova `ABELHA_INVITE_OTP_REQUIRED` ou defina `true` no backend. Preserve as variáveis de OTP. Confirme que `GET /api/v1/account/register/config` publicamente indica `otpRequired: true` e que o próximo resgate exige o código.
3. As contas já criadas conservam login, senha, perfil, organização e status de verificação. Para comprovar seus e-mails, disponibilize um fluxo autenticado futuro que envie um desafio de uso único ao endereço cadastrado, vinculado à conta e à sessão, com expiração e limite de tentativas. Atualize `email_verified_at` após confirmação válida. O cadastro atual consome convites somente para contas novas. Até existir esse fluxo, o status de verificação fica pendente e a recuperação segue as [regras vigentes](ABELHA-RECUPERACAO-DE-SENHA.md).

## Ativação do OTP em homologação
1. Confirmar alvo, conta legada e configuração HML. Aplicar `20261125_signup_email.sql` depois de `20261125_account_invites.sql`. Não reaplicar a migration inicial de convites se já estiver instalada. A migration nova é aditiva.
2. Configurar no backend (não em `VITE_*`) `ABELHA_OTP_SECRET` independente com ao menos 32 bytes aleatórios, `ABELHA_OTP_FROM` remetente verificado e `ABELHA_OTP_RESEND_API_KEY` chave de envio. O adaptador segue a [API de envio do Resend](https://resend.com/docs/api-reference/emails/send-email), com texto/HTML e chave de idempotência. Sem configuração válida, o fluxo recusa cadastro; não usa código de teste por padrão.
3. Validar navegador móvel/desktop, foco/colagem/estados, entrega real somente em caixa de e-mail de teste aprovada, reenvio e login. Não publicar frontend e backend incompatíveis. Nenhuma configuração de domínio, credencial, deploy ou migration remota foi feita nesta etapa. Para reduzir dados em logs, não registrar corpos de requisições dos endpoints de cadastro/verificação.
