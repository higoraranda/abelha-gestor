BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

UPDATE saas_features SET implemented=true,description=CASE key
  WHEN 'growth.outreach' THEN 'Prioridades, diagnóstico e preparação comercial.'
  WHEN 'growth.email_sequences' THEN 'Cadências manuais e lembretes na Agenda.'
  ELSE 'Materiais comerciais editáveis.' END
WHERE key IN ('growth.outreach','growth.email_sequences','growth.lead_magnets');
UPDATE saas_feature_flags SET mode='selective'
WHERE feature_key IN ('growth.outreach','growth.email_sequences','growth.lead_magnets');
INSERT INTO saas_selective_flags(organization_id,feature_key,enabled)
SELECT p.organization_id,f.key,true FROM saas_platform_owner p CROSS JOIN saas_features f
WHERE f.key IN ('growth.outreach','growth.email_sequences','growth.lead_magnets')
ON CONFLICT DO NOTHING;

ALTER TABLE opportunities ADD CONSTRAINT growth_opportunity_identity UNIQUE(organization_id,id);
CREATE TABLE growth_templates (
  organization_id uuid NOT NULL,
  user_id uuid NOT NULL,
  id uuid NOT NULL,
  kind text NOT NULL CHECK(kind IN ('profile','sequence','playbook','objection')),
  name text NOT NULL,
  data jsonb NOT NULL CHECK(jsonb_typeof(data)='object'),
  revision integer NOT NULL DEFAULT 1,
  PRIMARY KEY(organization_id,user_id,id),
  FOREIGN KEY(organization_id,user_id) REFERENCES users(organization_id,id) ON DELETE CASCADE
);
CREATE TABLE growth_opportunities (
  organization_id uuid NOT NULL,
  user_id uuid NOT NULL,
  opportunity_id uuid NOT NULL,
  profile_id uuid,
  lead_id uuid,
  sequence jsonb,
  strategy text,
  manual_priority text CHECK(manual_priority IN ('high','medium','low')),
  commercial_note text,
  commercial_service text,
  plan_state text CHECK(plan_state IN ('complete','dismissed')),
  plan_updated_at timestamptz,
  PRIMARY KEY(organization_id,user_id,opportunity_id),
  FOREIGN KEY(organization_id,user_id) REFERENCES users(organization_id,id) ON DELETE CASCADE,
  FOREIGN KEY(organization_id,opportunity_id) REFERENCES opportunities(organization_id,id) ON DELETE CASCADE,
  FOREIGN KEY(organization_id,user_id,profile_id) REFERENCES growth_templates(organization_id,user_id,id),
  FOREIGN KEY(organization_id,lead_id) REFERENCES lead_search_results(organization_id,id) ON DELETE SET NULL (lead_id)
);
CREATE TABLE growth_events (
  organization_id uuid NOT NULL,
  user_id uuid NOT NULL,
  opportunity_id uuid NOT NULL,
  id uuid NOT NULL,
  kind text NOT NULL,
  data jsonb NOT NULL CHECK(jsonb_typeof(data)='object'),
  fingerprint text NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(organization_id,user_id,id),
  FOREIGN KEY(organization_id,user_id,opportunity_id)
    REFERENCES growth_opportunities(organization_id,user_id,opportunity_id) ON DELETE CASCADE
);
CREATE INDEX growth_events_opportunity ON growth_events(organization_id,user_id,opportunity_id,at DESC);
CREATE TABLE growth_contact_blocks (
  organization_id uuid NOT NULL,
  client_id uuid NOT NULL,
  user_id uuid NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(organization_id,client_id),
  FOREIGN KEY(organization_id,client_id) REFERENCES clients(organization_id,id) ON DELETE CASCADE,
  FOREIGN KEY(organization_id,user_id) REFERENCES users(organization_id,id)
);
ALTER TABLE reminders ADD COLUMN growth_user_id uuid;
ALTER TABLE reminders ADD FOREIGN KEY(organization_id,growth_user_id) REFERENCES users(organization_id,id) ON DELETE CASCADE;
ALTER TABLE reminders ADD CHECK (growth_user_id IS NULL OR (linked_type IS NOT DISTINCT FROM 'growth' AND linked_id IS NOT NULL));
CREATE UNIQUE INDEX growth_one_reminder ON reminders(organization_id,growth_user_id,linked_id)
WHERE linked_type='growth' AND linked_id IS NOT NULL;

ALTER TABLE quote_proposals ADD COLUMN opportunity_id uuid;
ALTER TABLE quote_proposals ADD FOREIGN KEY(organization_id,opportunity_id)
  REFERENCES opportunities(organization_id,id) ON DELETE SET NULL (opportunity_id);
CREATE INDEX growth_quotes ON quote_proposals(organization_id,user_id,opportunity_id)
WHERE opportunity_id IS NOT NULL;

CREATE FUNCTION growth_pipeline_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' THEN
    DELETE FROM reminders WHERE organization_id=OLD.organization_id AND linked_id=OLD.id AND linked_type='growth' AND growth_user_id IS NOT NULL;
    RETURN OLD;
  END IF;
  IF NEW.stage IN ('won','lost') AND NEW.stage IS DISTINCT FROM OLD.stage THEN
    UPDATE growth_opportunities SET sequence=sequence||'{"status":"cancelled","dueAt":null}'::jsonb
      WHERE organization_id=NEW.organization_id AND opportunity_id=NEW.id AND sequence->>'status' IN ('waiting','active','paused','review');
    UPDATE reminders SET completed=true WHERE organization_id=NEW.organization_id AND linked_id=NEW.id AND linked_type='growth' AND growth_user_id IS NOT NULL AND NOT completed;
    INSERT INTO growth_events(organization_id,user_id,opportunity_id,id,kind,data,fingerprint)
      SELECT organization_id,user_id,opportunity_id,gen_random_uuid(),NEW.stage,'{}'::jsonb,'pipeline'
      FROM growth_opportunities WHERE organization_id=NEW.organization_id AND opportunity_id=NEW.id;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER growth_pipeline_change AFTER UPDATE OF stage OR DELETE ON opportunities
FOR EACH ROW EXECUTE FUNCTION growth_pipeline_change();

COMMIT;
