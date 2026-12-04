"""Keep verified payment fields out of authenticated application writes."""

from alembic import op

revision = "0004_billing_write_fence"
down_revision = "0003_subscriptions"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        CREATE FUNCTION operix.guard_subscription_payment() RETURNS trigger
        LANGUAGE plpgsql SET search_path = pg_catalog, operix, pg_temp AS $$
        BEGIN
            IF operix.actor() IS NULL THEN
                RETURN NEW;
            END IF;
            IF TG_OP = 'INSERT' THEN
                IF NEW.paid_through IS NOT NULL OR NEW.period_start IS NOT NULL
                    OR NEW.last_event_at IS NOT NULL OR NEW.last_event_rank <> 0 THEN
                    RAISE EXCEPTION 'Payment evidence requires webhook context'
                        USING ERRCODE = '42501';
                END IF;
            ELSIF ROW(NEW.period_start, NEW.paid_through, NEW.last_event_at, NEW.last_event_rank)
                IS DISTINCT FROM
                ROW(OLD.period_start, OLD.paid_through, OLD.last_event_at, OLD.last_event_rank) THEN
                RAISE EXCEPTION 'Payment evidence requires webhook context'
                    USING ERRCODE = '42501';
            END IF;
            RETURN NEW;
        END
        $$;
        CREATE TRIGGER guard_subscription_payment BEFORE INSERT OR UPDATE ON operix.subscriptions
        FOR EACH ROW EXECUTE FUNCTION operix.guard_subscription_payment();
        CREATE POLICY billing_event_webhook_only ON operix.billing_events AS RESTRICTIVE
            FOR INSERT TO operix_runtime WITH CHECK (operix.actor() IS NULL);
    """)


def downgrade() -> None:
    op.execute("""
        DROP POLICY billing_event_webhook_only ON operix.billing_events;
        DROP TRIGGER guard_subscription_payment ON operix.subscriptions;
        DROP FUNCTION operix.guard_subscription_payment();
    """)
