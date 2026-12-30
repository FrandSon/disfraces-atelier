"""Correcciones de integración: alias OLD y fecha efectiva de revocación."""
from alembic import op

revision = "0003_snapshot_and_revocation"
down_revision = "0002_preauth_nonces"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # PostgreSQL PL/pgSQL reserva OLD al pseudo-registro del trigger. El alias
    # `old` del baseline entraba en conflicto durante una reasignación real.
    op.execute("""
        CREATE OR REPLACE FUNCTION atelier.snapshot_component_terms() RETURNS trigger
        LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,atelier,pg_temp AS $$
        DECLARE copied integer; expected integer;
        BEGIN
          IF NEW.replaces_allocation_id IS NULL THEN
            INSERT INTO atelier.allocation_component_terms(allocation_id,unit_id,component_id,name_snapshot,expected_qty,replacement_cost)
              SELECT NEW.id,NEW.unit_id,id,name,expected_qty,replacement_cost
              FROM atelier.components WHERE unit_id=NEW.unit_id AND active;
          ELSE
            INSERT INTO atelier.allocation_component_terms(allocation_id,unit_id,component_id,name_snapshot,expected_qty,replacement_cost)
              SELECT NEW.id,NEW.unit_id,c.id,previous_terms.name_snapshot,previous_terms.expected_qty,previous_terms.replacement_cost
              FROM atelier.allocation_component_terms AS previous_terms
              JOIN atelier.components AS c ON c.unit_id=NEW.unit_id AND c.active
                AND c.name=previous_terms.name_snapshot AND c.expected_qty=previous_terms.expected_qty
              WHERE previous_terms.allocation_id=NEW.replaces_allocation_id;
            GET DIAGNOSTICS copied=ROW_COUNT;
            SELECT count(*) INTO expected FROM atelier.allocation_component_terms
              WHERE allocation_id=NEW.replaces_allocation_id;
            IF copied<>expected OR copied<>(SELECT count(*) FROM atelier.components WHERE unit_id=NEW.unit_id AND active)
              THEN RAISE check_violation USING MESSAGE='incompatible replacement component terms'; END IF;
          END IF;
          RETURN NEW;
        END $$
    """)
    op.execute("REVOKE ALL ON FUNCTION atelier.snapshot_component_terms() FROM PUBLIC, app_runtime")
    # now() es timestamp de inicio de transacción. Si reset/recovery esperó lock
    # de login concurrente, una sesión puede haber nacido después del inicio.
    # Revocar en tiempo de ejecución garantiza revoked_at >= created_at.
    op.execute("""
        CREATE OR REPLACE FUNCTION atelier.revoke_user_sessions(p_user uuid) RETURNS integer
        LANGUAGE plpgsql SET search_path=pg_catalog,atelier AS $$
        DECLARE n integer;
        BEGIN
          UPDATE atelier.sessions SET revoked_at=GREATEST(clock_timestamp(),created_at)
            WHERE user_id=p_user AND revoked_at IS NULL;
          GET DIAGNOSTICS n=ROW_COUNT; RETURN n;
        END $$
    """)
    op.execute("REVOKE ALL ON FUNCTION atelier.revoke_user_sessions(uuid) FROM PUBLIC")
    op.execute("GRANT EXECUTE ON FUNCTION atelier.revoke_user_sessions(uuid) TO app_runtime")


def downgrade() -> None:
    raise RuntimeError("Downgrade restablecería defectos de integridad; usar revisión correctiva")
