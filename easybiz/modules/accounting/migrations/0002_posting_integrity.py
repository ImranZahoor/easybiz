from django.db import migrations

# Posting integrity enforced in the database, so no code path (ORM, SQL, a future service) can leave a
# posted entry unbalanced or mutate a posted line. Runs in every tenant schema; unqualified names
# resolve via the tenant's search_path.

FORWARD = r"""
-- Balanced-at-commit: sum a posted entry's lines in base currency; reject if debit <> credit.
CREATE OR REPLACE FUNCTION acc_assert_balanced() RETURNS trigger AS $$
DECLARE eid uuid; st text; d numeric; c numeric;
BEGIN
    eid := COALESCE(NEW.entry_id, OLD.entry_id);
    SELECT status INTO st FROM acc_journal_entry WHERE id = eid;
    IF st IS NULL THEN            -- the whole entry went away in this txn; nothing to balance
        RETURN NULL;
    END IF;
    IF st = 'posted' THEN
        SELECT COALESCE(SUM(base_debit), 0), COALESCE(SUM(base_credit), 0) INTO d, c
          FROM acc_journal_line WHERE entry_id = eid;
        IF d <> c THEN
            RAISE EXCEPTION 'journal entry % is not balanced: debit % <> credit %', eid, d, c;
        END IF;
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION acc_assert_entry_balanced() RETURNS trigger AS $$
DECLARE d numeric; c numeric;
BEGIN
    IF NEW.status = 'posted' THEN
        SELECT COALESCE(SUM(base_debit), 0), COALESCE(SUM(base_credit), 0) INTO d, c
          FROM acc_journal_line WHERE entry_id = NEW.id;
        IF d <> c THEN
            RAISE EXCEPTION 'journal entry % is not balanced: debit % <> credit %', NEW.id, d, c;
        END IF;
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- Deferred: the whole entry + its lines must balance together at commit, not line-by-line.
CREATE CONSTRAINT TRIGGER acc_line_balanced_trg
    AFTER INSERT OR UPDATE OR DELETE ON acc_journal_line
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION acc_assert_balanced();

CREATE CONSTRAINT TRIGGER acc_entry_balanced_trg
    AFTER INSERT OR UPDATE ON acc_journal_entry
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION acc_assert_entry_balanced();

-- Immutable posted lines: a posted entry's lines can never be updated or deleted (reversal posts a
-- fresh mirror entry instead). Immediate, so the write fails on the spot.
CREATE OR REPLACE FUNCTION acc_block_posted_line() RETURNS trigger AS $$
DECLARE st text;
BEGIN
    SELECT status INTO st FROM acc_journal_entry WHERE id = OLD.entry_id;
    IF st = 'posted' THEN
        RAISE EXCEPTION 'posted journal lines are immutable (entry %)', OLD.entry_id;
    END IF;
    RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER acc_block_posted_line_trg
    BEFORE UPDATE OR DELETE ON acc_journal_line
    FOR EACH ROW EXECUTE FUNCTION acc_block_posted_line();
"""

REVERSE = r"""
DROP TRIGGER IF EXISTS acc_block_posted_line_trg ON acc_journal_line;
DROP TRIGGER IF EXISTS acc_entry_balanced_trg ON acc_journal_entry;
DROP TRIGGER IF EXISTS acc_line_balanced_trg ON acc_journal_line;
DROP FUNCTION IF EXISTS acc_block_posted_line();
DROP FUNCTION IF EXISTS acc_assert_entry_balanced();
DROP FUNCTION IF EXISTS acc_assert_balanced();
"""


class Migration(migrations.Migration):
    dependencies = [("accounting", "0001_initial")]
    operations = [migrations.RunSQL(FORWARD, REVERSE)]
