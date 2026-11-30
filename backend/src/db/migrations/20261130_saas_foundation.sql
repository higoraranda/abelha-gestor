BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

ALTER TABLE organizations ADD COLUMN platform_suspended_at timestamptz;
ALTER TABLE users ADD COLUMN platform_suspended_at timestamptz, ADD COLUMN platform_last_sign_in_at timestamptz;

CREATE TABLE saas_platform_owner (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  user_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id,user_id) REFERENCES users(organization_id,id) ON DELETE RESTRICT
);
CREATE FUNCTION saas_validate_platform_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM users u JOIN organizations o ON o.id=u.organization_id
    WHERE u.id=NEW.user_id AND u.organization_id=NEW.organization_id
      AND u.account_role='owner' AND u.password_hash IS NOT NULL
      AND u.account_disabled_at IS NULL AND u.platform_suspended_at IS NULL AND o.platform_suspended_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Platform owner must be an active owner' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER saas_valid_owner BEFORE INSERT OR UPDATE ON saas_platform_owner
FOR EACH ROW EXECUTE FUNCTION saas_validate_platform_owner();
CREATE FUNCTION saas_preserve_platform_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME='users' THEN
    IF EXISTS (SELECT 1 FROM saas_platform_owner WHERE user_id=OLD.id)
       AND (NEW.account_role <> 'owner' OR NEW.password_hash IS NULL OR NEW.platform_suspended_at IS NOT NULL OR NEW.account_disabled_at IS NOT NULL) THEN
      RAISE EXCEPTION 'Platform owner must remain active' USING ERRCODE='23514';
    END IF;
  ELSIF NEW.platform_suspended_at IS NOT NULL AND
        EXISTS (SELECT 1 FROM saas_platform_owner WHERE organization_id=OLD.id) THEN
    RAISE EXCEPTION 'Platform owner organization must remain active' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER saas_user_owner_active BEFORE UPDATE OF account_role,password_hash,platform_suspended_at,account_disabled_at ON users
FOR EACH ROW EXECUTE FUNCTION saas_preserve_platform_owner();
CREATE TRIGGER saas_org_owner_active BEFORE UPDATE OF platform_suspended_at ON organizations
FOR EACH ROW EXECUTE FUNCTION saas_preserve_platform_owner();

CREATE TABLE saas_plans (
  code text PRIMARY KEY CHECK (code ~ '^[a-z][a-z0-9_]{0,31}$'),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  description text NOT NULL CHECK (length(description) BETWEEN 1 AND 500)
);
CREATE TABLE saas_features (
  key text PRIMARY KEY CHECK (key ~ '^[a-z_]+\.[a-z_]+$'),
  label text NOT NULL,
  description text NOT NULL,
  premium boolean NOT NULL,
  implemented boolean NOT NULL
);
CREATE TABLE saas_plan_features (
  plan_code text NOT NULL REFERENCES saas_plans(code),
  feature_key text NOT NULL REFERENCES saas_features(key),
  limit_quantity integer CHECK (limit_quantity >= 0),
  PRIMARY KEY (plan_code,feature_key)
);
CREATE TABLE saas_organization_plans (
  organization_id uuid PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
  plan_code text NOT NULL REFERENCES saas_plans(code),
  source text NOT NULL CHECK (source IN ('manual','legacy'))
);
CREATE TABLE saas_entitlement_overrides (
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  feature_key text NOT NULL REFERENCES saas_features(key),
  decision text NOT NULL CHECK (decision IN ('grant','deny')),
  expires_at timestamptz,
  limit_quantity integer CHECK (limit_quantity >= 0),
  CHECK (decision='grant' OR limit_quantity IS NULL),
  PRIMARY KEY (organization_id,feature_key)
);
CREATE TABLE saas_feature_flags (
  feature_key text PRIMARY KEY REFERENCES saas_features(key),
  mode text NOT NULL CHECK (mode IN ('enabled','disabled','selective'))
);
CREATE TABLE saas_selective_flags (
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  feature_key text NOT NULL REFERENCES saas_feature_flags(feature_key),
  enabled boolean NOT NULL,
  PRIMARY KEY (organization_id,feature_key)
);
CREATE TABLE saas_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  organization_id uuid REFERENCES organizations(id) ON DELETE RESTRICT,
  action text NOT NULL,
  target text NOT NULL,
  before_state jsonb,
  after_state jsonb,
  reason text NOT NULL CHECK (length(reason) BETWEEN 1 AND 500),
  correlation_id uuid NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX saas_audit_recent ON saas_audit(created_at DESC,id);
CREATE INDEX saas_audit_organization ON saas_audit(organization_id,created_at DESC,id);
CREATE FUNCTION saas_reject_audit_changes() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'SaaS audit records are append-only';
END;
$$;
CREATE TRIGGER saas_audit_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON saas_audit
  FOR EACH STATEMENT EXECUTE FUNCTION saas_reject_audit_changes();
CREATE FUNCTION saas_reject_owner_removal() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'The platform owner cannot be removed' USING ERRCODE='23514';
END;
$$;
CREATE TRIGGER saas_keep_last_platform_owner BEFORE DELETE OR TRUNCATE ON saas_platform_owner
  FOR EACH STATEMENT EXECUTE FUNCTION saas_reject_owner_removal();
CREATE TABLE saas_usage_counters (
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  feature_key text NOT NULL REFERENCES saas_features(key),
  period_start date NOT NULL,
  quantity bigint NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  PRIMARY KEY (organization_id,feature_key,period_start)
);
CREATE TABLE saas_usage_operations (
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  feature_key text NOT NULL REFERENCES saas_features(key),
  operation_key text NOT NULL CHECK (length(operation_key) BETWEEN 1 AND 160),
  fingerprint text NOT NULL CHECK (length(fingerprint) BETWEEN 1 AND 128),
  period_start date NOT NULL,
  result_id uuid,
  PRIMARY KEY (organization_id,feature_key,operation_key)
);

INSERT INTO saas_plans VALUES
  ('free','Free','Clientes, CRM, projetos, tarefas e organização pessoal.'),
  ('pro','Pro','Fluxo comercial avançado, do orçamento à execução do projeto.');
INSERT INTO saas_features VALUES
  ('crm.basic','CRM e clientes','Administração básica da carteira.',false,true),
  ('projects.basic','Projetos','Gerenciamento de projetos.',false,true),
  ('tasks.basic','Tarefas','Gerenciamento de tarefas.',false,true),
  ('personal.basic','Personal','Organização pessoal.',false,true),
  ('commercial.calculator','Calculadora avançada','Composição detalhada do orçamento.',true,true),
  ('commercial.proposals','Propostas interativas','Rascunhos e publicação de propostas.',true,true),
  ('commercial.contracts','Contratos comerciais','Aceite, publicação e formalização.',true,true),
  ('commercial.project_conversion','Conversão em projetos','Planejamento de tarefas a partir do contrato.',true,true),
  ('commercial.prompt_generation','Geração de prompts','Prompts do projeto e da próxima ação.',true,true),
  ('prospecting.advanced','Prospecção avançada','Recurso reservado para uma versão futura.',true,false),
  ('growth.outreach','Abelha Growth','Recurso reservado para uma versão futura.',true,false),
  ('growth.email_sequences','Sequências de e-mail','Recurso reservado para uma versão futura.',true,false),
  ('growth.lead_magnets','Materiais de captação','Recurso reservado para uma versão futura.',true,false),
  ('automation.advanced','Automações comerciais','Recurso reservado para uma versão futura.',true,false),
  ('integrations.evolution','WhatsApp Evolution','Disponibilidade operacional do WhatsApp.',false,true),
  ('integrations.delivery','Entregas e evidências','Disponibilidade operacional do recebimento de evidências.',false,true);
INSERT INTO saas_plan_features(plan_code,feature_key)
  SELECT 'free',key FROM saas_features WHERE NOT premium
  UNION ALL SELECT 'pro',key FROM saas_features WHERE implemented;
INSERT INTO saas_feature_flags(feature_key,mode)
  SELECT key,CASE WHEN implemented THEN 'enabled' ELSE 'disabled' END
  FROM saas_features WHERE premium OR key LIKE 'integrations.%';

COMMIT;
