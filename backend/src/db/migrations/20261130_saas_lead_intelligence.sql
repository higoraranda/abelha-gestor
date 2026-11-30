BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

UPDATE saas_features SET description='Pesquisa, qualificação e histórico de oportunidades comerciais.', implemented=true
WHERE key='prospecting.advanced';
UPDATE saas_feature_flags SET mode='selective' WHERE feature_key='prospecting.advanced';
INSERT INTO saas_selective_flags(organization_id,feature_key,enabled)
SELECT organization_id,'prospecting.advanced',true FROM saas_platform_owner;

INSERT INTO saas_features(key,label,description,premium,implemented) VALUES
  ('prospecting.local_search','Buscas locais','Consultas de estabelecimentos.',true,true),
  ('prospecting.smart_search','Buscas inteligentes','Execuções automatizadas de qualificação.',true,false),
  ('prospecting.external_query','Consultas externas','Operações enviadas à fonte externa.',true,true),
  ('prospecting.approach','Abordagens comerciais','Rascunhos de abordagem gerados.',true,true);
INSERT INTO saas_feature_flags(feature_key,mode) VALUES
  ('prospecting.local_search','selective'),('prospecting.smart_search','selective'),
  ('prospecting.external_query','selective'),('prospecting.approach','selective');
INSERT INTO saas_selective_flags(organization_id,feature_key,enabled)
SELECT p.organization_id,f.key,true
FROM saas_platform_owner p CROSS JOIN saas_features f
WHERE f.key IN ('prospecting.local_search','prospecting.smart_search','prospecting.external_query','prospecting.approach');

CREATE TABLE lead_searches (
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  id uuid NOT NULL,
  scope_key text NOT NULL,
  criteria jsonb NOT NULL,
  status text NOT NULL CHECK(status IN ('running','complete','partial','failed','cancelled')),
  detail text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(organization_id,id)
);
CREATE INDEX lead_searches_history_idx ON lead_searches(organization_id,created_at DESC);
CREATE INDEX lead_searches_scope_idx ON lead_searches(organization_id,scope_key,created_at DESC);

CREATE TABLE lead_search_results (
  organization_id uuid NOT NULL,
  search_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  identity_key text NOT NULL,
  data jsonb NOT NULL,
  score jsonb,
  outreach jsonb,
  client_id uuid,
  PRIMARY KEY(organization_id,id),
  UNIQUE(organization_id,search_id,identity_key),
  FOREIGN KEY(organization_id,search_id) REFERENCES lead_searches(organization_id,id) ON DELETE CASCADE,
  FOREIGN KEY(organization_id,client_id) REFERENCES clients(organization_id,id) ON DELETE SET NULL (client_id)
);
CREATE INDEX lead_search_results_identity_idx ON lead_search_results(organization_id,identity_key);

CREATE TABLE lead_feedback (
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  scope_key text NOT NULL,
  identity_key text NOT NULL,
  decision text CHECK(decision IN ('favorite','dismissed')),
  reason text NOT NULL DEFAULT '',
  PRIMARY KEY(organization_id,scope_key,identity_key)
);

CREATE TABLE lead_provider_budget (
  provider text PRIMARY KEY,
  day date NOT NULL,
  quantity integer NOT NULL CHECK(quantity>0),
  last_reserved_at timestamptz NOT NULL
);

COMMIT;
