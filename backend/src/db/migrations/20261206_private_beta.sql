BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE users ADD COLUMN beta_tester boolean NOT NULL DEFAULT false;
ALTER TABLE account_invites ADD COLUMN beta_tester boolean NOT NULL DEFAULT false;
ALTER TABLE users ADD CONSTRAINT users_beta_tester_member CHECK (NOT beta_tester OR account_role='member');

ALTER TABLE quote_proposals
  ADD COLUMN archived_at timestamptz,
  ADD COLUMN deleted_at timestamptz,
  ADD CONSTRAINT quote_proposals_single_disposition CHECK (archived_at IS NULL OR deleted_at IS NULL);

INSERT INTO saas_features(key,label,description,premium,implemented) VALUES
  ('beta.dashboard','Dashboard da beta','Indicadores da carteira e agenda.',false,true),
  ('beta.agenda','Agenda da beta','Compromissos da carteira.',false,true),
  ('beta.finance','Financeiro comercial da beta','Recebimentos, despesas e projeções.',false,true),
  ('beta.personal_finance','Finanças pessoais da beta','Leituras de fatura e metas.',false,true),
  ('beta.subscriptions','Assinaturas pessoais da beta','Controle de contas e assinaturas.',false,true),
  ('beta.pipeline','Pipeline da beta','Liberação individual do pipeline comercial.',false,true);

COMMIT;
