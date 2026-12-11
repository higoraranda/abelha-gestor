CREATE UNIQUE INDEX IF NOT EXISTS clients_org_identity ON clients (organization_id, id);

CREATE TABLE finance_recurrences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  client_id uuid,
  description varchar(500) NOT NULL,
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  category varchar(30) NOT NULL CHECK (category IN ('services','subscriptions','products','other')),
  frequency varchar(20) NOT NULL CHECK (frequency IN ('weekly','biweekly','monthly','quarterly','semiannual','annual')),
  first_due_date date NOT NULL,
  end_date date CHECK (end_date >= first_due_date),
  effective_from date NOT NULL,
  generated_through date NOT NULL,
  notes text,
  status varchar(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id),
  FOREIGN KEY (organization_id, client_id) REFERENCES clients(organization_id, id)
);

ALTER TABLE receivables
  ALTER COLUMN client_id DROP NOT NULL,
  ALTER COLUMN contract_id DROP NOT NULL,
  DROP CONSTRAINT receivables_kind_check,
  ADD COLUMN recurrence_id uuid,
  ADD COLUMN category varchar(30) CHECK (category IN ('services','subscriptions','products','other')),
  ADD COLUMN notes text,
  ADD CONSTRAINT receivables_source_check CHECK (
    (kind IN ('setup_installment','monthly_fee') AND contract_id IS NOT NULL AND client_id IS NOT NULL
      AND recurrence_id IS NULL AND category IS NULL)
    OR (kind = 'standalone' AND contract_id IS NULL AND recurrence_id IS NULL
      AND category IS NOT NULL AND installment_number IS NULL)
    OR (kind = 'recurring' AND contract_id IS NULL AND recurrence_id IS NOT NULL
      AND category IS NOT NULL AND installment_number IS NULL)
  ),
  ADD CONSTRAINT receivables_finance_client_fk FOREIGN KEY (organization_id, client_id)
    REFERENCES clients(organization_id, id),
  ADD FOREIGN KEY (recurrence_id, organization_id)
    REFERENCES finance_recurrences(id, organization_id) ON DELETE CASCADE,
  ADD UNIQUE (recurrence_id, due_date);

CREATE INDEX idx_finance_recurrences_org ON finance_recurrences (organization_id, client_id);
CREATE INDEX idx_finance_recurrences_generation ON finance_recurrences (generated_through)
  WHERE status = 'active';

-- Preserve manual history if its optional CRM client is deleted. Existing contract cascades still apply.
CREATE FUNCTION detach_finance_client() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE finance_recurrences SET client_id = NULL
    WHERE client_id = OLD.id AND organization_id = OLD.organization_id;
  UPDATE receivables SET client_id = NULL
    WHERE client_id = OLD.id AND organization_id = OLD.organization_id AND contract_id IS NULL;
  RETURN OLD;
END;
$$;

CREATE TRIGGER detach_finance_client BEFORE DELETE ON clients
  FOR EACH ROW EXECUTE FUNCTION detach_finance_client();

CREATE VIEW finance_recurring_mrr AS
SELECT id AS recurrence_id, organization_id, client_id,
  amount * CASE frequency WHEN 'weekly' THEN 52 WHEN 'biweekly' THEN 26
    WHEN 'monthly' THEN 12 WHEN 'quarterly' THEN 4 WHEN 'semiannual' THEN 2 ELSE 1 END / 12 AS amount
FROM finance_recurrences
WHERE status = 'active'
  AND (end_date IS NULL OR end_date >= (now() AT TIME ZONE 'America/Sao_Paulo')::date);

-- Serialize edits and scheduler runs by recurrence. Offsets always start at the original
-- day of the month, so February does not change the anchor of later occurrences.
CREATE FUNCTION generate_finance_receivables(target uuid, tenant uuid, through_date date)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  rule finance_recurrences%ROWTYPE;
  lower_date date;
  upper_date date;
  step_days integer;
  step_months integer;
  first_offset integer;
  last_offset integer;
BEGIN
  SELECT * INTO rule FROM finance_recurrences
  WHERE id = target AND organization_id = tenant FOR UPDATE;
  IF NOT FOUND OR rule.status <> 'active' OR rule.generated_through >= through_date THEN RETURN; END IF;

  lower_date := greatest(rule.first_due_date, rule.effective_from, rule.generated_through + 1);
  upper_date := least(through_date, rule.end_date);
  step_days := CASE rule.frequency WHEN 'weekly' THEN 7 WHEN 'biweekly' THEN 14 END;
  step_months := CASE rule.frequency WHEN 'monthly' THEN 1 WHEN 'quarterly' THEN 3
    WHEN 'semiannual' THEN 6 WHEN 'annual' THEN 12 END;

  IF lower_date <= upper_date THEN
    IF step_days IS NOT NULL THEN
      first_offset := (lower_date - rule.first_due_date) / step_days;
      last_offset := (upper_date - rule.first_due_date) / step_days;
    ELSE
      first_offset := ((extract(year FROM lower_date) - extract(year FROM rule.first_due_date)) * 12
        + extract(month FROM lower_date) - extract(month FROM rule.first_due_date))::integer / step_months;
      last_offset := ((extract(year FROM upper_date) - extract(year FROM rule.first_due_date)) * 12
        + extract(month FROM upper_date) - extract(month FROM rule.first_due_date))::integer / step_months;
    END IF;

    INSERT INTO receivables (organization_id, client_id, recurrence_id, kind, description, amount, due_date, category, notes)
    SELECT rule.organization_id, rule.client_id, rule.id, 'recurring', rule.description, rule.amount,
      schedule.due_date, rule.category, rule.notes
    FROM generate_series(first_offset, last_offset) AS occurrence(n)
    CROSS JOIN LATERAL (
      SELECT CASE WHEN step_days IS NOT NULL THEN rule.first_due_date + occurrence.n * step_days
        ELSE (rule.first_due_date + make_interval(months => occurrence.n * step_months))::date END AS due_date
    ) AS schedule
    WHERE schedule.due_date BETWEEN lower_date AND upper_date
    ON CONFLICT (recurrence_id, due_date) DO UPDATE
      SET client_id = excluded.client_id, description = excluded.description, amount = excluded.amount,
        category = excluded.category, notes = excluded.notes, status = 'open', updated_at = now()
      WHERE receivables.status = 'cancelled';
  END IF;

  UPDATE finance_recurrences SET generated_through = through_date
    WHERE id = rule.id;
END;
$$;
