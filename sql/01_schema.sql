\set ON_ERROR_STOP on
-- Ejecutar después de 00_roles.sql en la misma BD desechable.
BEGIN;
SET LOCAL ROLE migraciones;
SET LOCAL search_path = pg_catalog, atelier, public; -- public requerido para operador GiST instalado por administrador.
CREATE DOMAIN atelier.uuid_v4 AS uuid CHECK (substring(VALUE::text,15,1)='4' AND substring(VALUE::text,20,1) IN ('8','9','a','b'));
CREATE DOMAIN atelier.usd AS numeric(12,2) CHECK (VALUE >= 0 AND VALUE <> 'NaN'::numeric);
CREATE DOMAIN atelier.pct AS numeric(5,2) CHECK (VALUE BETWEEN 0 AND 100 AND VALUE <> 'NaN'::numeric);
CREATE DOMAIN atelier.digest AS text CHECK (VALUE ~ '^[0-9a-f]{64}$'); -- digest hexadecimal, nunca token crudo.
CREATE TYPE atelier.user_role AS ENUM ('empleado','administrador');
CREATE TYPE atelier.client_type AS ENUM ('web','android');
CREATE TYPE atelier.physical_state AS ENUM ('disponible','pendiente_inspeccion','en_lavanderia','en_reparacion','danado','dado_de_baja');
CREATE TYPE atelier.allocation_state AS ENUM ('reservado','alquilado','devuelto','cancelado','expirado');
CREATE TYPE atelier.ticket_state AS ENUM ('reservado','alquilado','en_inspeccion','liquidado','cancelado','expirado');
CREATE TYPE atelier.payment_kind AS ENUM ('advance','rent','deposit_received','deposit_refunded','deposit_retained','reversal');
-- Catálogo cerrado para piezas e incidencias, resuelto en contrato API.
CREATE TYPE atelier.piece_condition AS ENUM ('bueno','manchado','danado','faltante');
CREATE TYPE atelier.incident_kind AS ENUM ('late','cleaning','repair','missing');
CREATE TABLE atelier.users (
 id atelier.uuid_v4 PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(),
 username text NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9][a-z0-9._-]{2,63}$'),
 password_hash text NOT NULL CHECK (password_hash LIKE '$argon2id$%'), role atelier.user_role NOT NULL,
 active boolean NOT NULL DEFAULT true, must_reset boolean NOT NULL DEFAULT true, version bigint NOT NULL DEFAULT 1 CHECK(version>0)
);
CREATE TABLE atelier.sessions (
 id atelier.uuid_v4 PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(),
 user_id atelier.uuid_v4 NOT NULL REFERENCES atelier.users(id), token_hash atelier.digest NOT NULL UNIQUE,
 client atelier.client_type NOT NULL, csrf_hash atelier.digest, last_seen timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL,
 revoked_at timestamptz,
 CHECK ((client='web' AND csrf_hash IS NOT NULL) OR (client='android' AND csrf_hash IS NULL)),
 CHECK (last_seen>=created_at AND expires_at>created_at AND expires_at<=created_at+interval '8 hours'),
 CHECK (revoked_at IS NULL OR revoked_at>=created_at)
);
CREATE INDEX sessions_user_active ON atelier.sessions(user_id) WHERE revoked_at IS NULL;
CREATE INDEX sessions_expiry ON atelier.sessions(expires_at);
CREATE TABLE atelier.login_limits (
 id atelier.uuid_v4 PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(),
 scope text NOT NULL CHECK(scope IN ('account','ip')), key_hash atelier.digest NOT NULL,
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts>=0), window_start timestamptz NOT NULL DEFAULT now(), locked_until timestamptz,
 UNIQUE(scope,key_hash)
);
CREATE TABLE atelier.reset_tokens (
 id atelier.uuid_v4 PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(),
 user_id atelier.uuid_v4 NOT NULL REFERENCES atelier.users(id), digest atelier.digest NOT NULL UNIQUE,
 expires_at timestamptz NOT NULL CHECK(expires_at>created_at), used_at timestamptz CHECK(used_at IS NULL OR used_at>=created_at)
);
CREATE TABLE atelier.reauth_tokens (
 id atelier.uuid_v4 PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(),
 session_id atelier.uuid_v4 NOT NULL REFERENCES atelier.sessions(id) ON DELETE RESTRICT, digest atelier.digest NOT NULL UNIQUE,
 expires_at timestamptz NOT NULL CHECK(expires_at>created_at AND expires_at<=created_at+interval '5 minutes'),
 used_at timestamptz CHECK(used_at IS NULL OR used_at>=created_at), purpose text NOT NULL CHECK(purpose IN ('createUser','updateUser','unlockUser','resetUser','updateModel','createUnit','updateUnit','createComponent','updateComponent','createTariff','settleReturn','reversePayment'))
);
CREATE TABLE atelier.customers (
 id atelier.uuid_v4 PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(),
 name text NOT NULL CHECK(char_length(btrim(name)) BETWEEN 1 AND 120), phone text NOT NULL CHECK(phone ~ '^[+0-9][0-9 ()-]{6,23}$'),
 email text CHECK(char_length(email) BETWEEN 3 AND 254), active boolean NOT NULL DEFAULT true
);
CREATE TABLE atelier.models (
 id atelier.uuid_v4 PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(),
 name text NOT NULL CHECK(char_length(btrim(name)) BETWEEN 1 AND 120), category text NOT NULL CHECK(char_length(btrim(category)) BETWEEN 1 AND 80),
 description text NOT NULL DEFAULT '' CHECK(char_length(description)<=1000), active boolean NOT NULL DEFAULT true, version bigint NOT NULL DEFAULT 1 CHECK(version>0)
);
CREATE TABLE atelier.units (
 id atelier.uuid_v4 PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(),
 model_id atelier.uuid_v4 NOT NULL REFERENCES atelier.models(id), sku text NOT NULL UNIQUE CHECK(sku ~ '^[A-Z0-9][A-Z0-9_-]{0,39}$'),
 size text NOT NULL CHECK(char_length(btrim(size)) BETWEEN 1 AND 32), physical_state atelier.physical_state NOT NULL DEFAULT 'disponible',
 last_return_date date, version bigint NOT NULL DEFAULT 1 CHECK(version>0), UNIQUE(id,model_id)
);
CREATE INDEX units_inventory ON atelier.units(model_id,physical_state,size);
CREATE TABLE atelier.components (
 id atelier.uuid_v4 PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(),
 unit_id atelier.uuid_v4 NOT NULL REFERENCES atelier.units(id), name text NOT NULL CHECK(char_length(btrim(name)) BETWEEN 1 AND 120),
 expected_qty integer NOT NULL CHECK(expected_qty BETWEEN 1 AND 1000), condition atelier.piece_condition NOT NULL,
 replacement_cost atelier.usd NOT NULL, active boolean NOT NULL DEFAULT true, UNIQUE(unit_id,name), UNIQUE(id,unit_id)
);
CREATE TABLE atelier.unit_events (
 id atelier.uuid_v4 PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(),
 unit_id atelier.uuid_v4 NOT NULL REFERENCES atelier.units(id), actor_id atelier.uuid_v4 NOT NULL REFERENCES atelier.users(id),
 old_state atelier.physical_state NOT NULL, new_state atelier.physical_state NOT NULL,
 reason text NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 1 AND 500), CHECK(old_state<>new_state)
);
CREATE TABLE atelier.tariff_versions (
 id atelier.uuid_v4 PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(),
 model_id atelier.uuid_v4 NOT NULL REFERENCES atelier.models(id), valid_from date NOT NULL CHECK(isfinite(valid_from)),
 base_days integer NOT NULL CHECK(base_days BETWEEN 1 AND 366), base_price atelier.usd NOT NULL, extra_day atelier.usd NOT NULL,
 late_day atelier.usd NOT NULL, cleaning atelier.usd NOT NULL, repair atelier.usd NOT NULL, advance_pct atelier.pct NOT NULL,
 deposit atelier.usd NOT NULL, author_id atelier.uuid_v4 NOT NULL REFERENCES atelier.users(id),
 UNIQUE(model_id,valid_from), UNIQUE(id,model_id)
);
CREATE TABLE atelier.tickets (
 id atelier.uuid_v4 PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(),
 customer_id atelier.uuid_v4 NOT NULL REFERENCES atelier.customers(id), operator_id atelier.uuid_v4 NOT NULL REFERENCES atelier.users(id),
 status atelier.ticket_state NOT NULL, pickup_date date NOT NULL CHECK(isfinite(pickup_date)), due_date date NOT NULL CHECK(isfinite(due_date)),
 delivered_at timestamptz, closed_at timestamptz, version bigint NOT NULL DEFAULT 1 CHECK(version>0),
 CHECK (due_date>=pickup_date AND due_date-pickup_date<=365),
 CHECK ((delivered_at IS NOT NULL)=(status IN ('alquilado','en_inspeccion','liquidado'))),
 CHECK ((closed_at IS NOT NULL)=(status IN ('cancelado','expirado','liquidado'))),
 CHECK(delivered_at IS NULL OR delivered_at>=created_at), CHECK(closed_at IS NULL OR closed_at>=COALESCE(delivered_at,created_at))
);
CREATE INDEX tickets_overdue ON atelier.tickets(due_date) WHERE status='alquilado';
CREATE INDEX tickets_customer ON atelier.tickets(customer_id,created_at DESC);
CREATE TABLE atelier.allocations (
 id atelier.uuid_v4 PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(),
 ticket_id atelier.uuid_v4 NOT NULL REFERENCES atelier.tickets(id), unit_id atelier.uuid_v4 NOT NULL, model_id atelier.uuid_v4 NOT NULL,
 period daterange NOT NULL, status atelier.allocation_state NOT NULL, tariff_version_id atelier.uuid_v4 NOT NULL,
 agreed_price atelier.usd NOT NULL, deposit atelier.usd NOT NULL, advance_pct atelier.pct NOT NULL,
 replaces_allocation_id atelier.uuid_v4 UNIQUE, UNIQUE(id,ticket_id), UNIQUE(id,unit_id),
 FOREIGN KEY(unit_id,model_id) REFERENCES atelier.units(id,model_id), FOREIGN KEY(tariff_version_id,model_id) REFERENCES atelier.tariff_versions(id,model_id),
 FOREIGN KEY(replaces_allocation_id,ticket_id) REFERENCES atelier.allocations(id,ticket_id),
 CHECK(id IS DISTINCT FROM replaces_allocation_id),
 CHECK(NOT isempty(period) AND NOT lower_inf(period) AND NOT upper_inf(period) AND isfinite(lower(period)) AND isfinite(upper(period)) AND lower_inc(period) AND NOT upper_inc(period)),
 CONSTRAINT allocation_no_overlap EXCLUDE USING gist (unit_id WITH =, period WITH &&) WHERE(status IN ('reservado','alquilado'))
);
CREATE UNIQUE INDEX allocation_one_active_rental ON atelier.allocations(unit_id) WHERE status='alquilado';
CREATE UNIQUE INDEX allocation_valid_unit_ticket ON atelier.allocations(ticket_id,unit_id) WHERE status NOT IN ('cancelado','expirado');
CREATE INDEX allocation_ticket ON atelier.allocations(ticket_id);
-- Términos de cada pieza se congelan en la confirmación, antes de la entrega.
CREATE TABLE atelier.allocation_component_terms (
 id atelier.uuid_v4 PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(),
 allocation_id atelier.uuid_v4 NOT NULL, unit_id atelier.uuid_v4 NOT NULL, component_id atelier.uuid_v4 NOT NULL,
 name_snapshot text NOT NULL CHECK(char_length(name_snapshot) BETWEEN 1 AND 120), expected_qty integer NOT NULL CHECK(expected_qty BETWEEN 1 AND 1000),
 replacement_cost atelier.usd NOT NULL,
 FOREIGN KEY(allocation_id,unit_id) REFERENCES atelier.allocations(id,unit_id), FOREIGN KEY(component_id,unit_id) REFERENCES atelier.components(id,unit_id),
 UNIQUE(allocation_id,component_id), UNIQUE(allocation_id,component_id,unit_id)
);
CREATE TABLE atelier.ticket_components (
 id atelier.uuid_v4 PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(),
 allocation_id atelier.uuid_v4 NOT NULL, unit_id atelier.uuid_v4 NOT NULL, component_id atelier.uuid_v4 NOT NULL,
 name_snapshot text NOT NULL CHECK(char_length(name_snapshot) BETWEEN 1 AND 120), delivered_qty integer NOT NULL CHECK(delivered_qty BETWEEN 0 AND 1000),
 condition_out atelier.piece_condition NOT NULL, replacement_cost atelier.usd NOT NULL,
 FOREIGN KEY(allocation_id,unit_id) REFERENCES atelier.allocations(id,unit_id), FOREIGN KEY(component_id,unit_id) REFERENCES atelier.components(id,unit_id),
 FOREIGN KEY(allocation_id,component_id,unit_id) REFERENCES atelier.allocation_component_terms(allocation_id,component_id,unit_id),
 UNIQUE(allocation_id,component_id), UNIQUE(id,allocation_id)
);
CREATE TABLE atelier.extensions (
 id atelier.uuid_v4 PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(),
 ticket_id atelier.uuid_v4 NOT NULL REFERENCES atelier.tickets(id), old_due date NOT NULL, new_due date NOT NULL CHECK(new_due>old_due),
 amount atelier.usd NOT NULL, actor_id atelier.uuid_v4 NOT NULL REFERENCES atelier.users(id), consent_note text NOT NULL CHECK(char_length(btrim(consent_note)) BETWEEN 1 AND 500), UNIQUE(ticket_id,old_due)
);
CREATE TABLE atelier.returns (
 id atelier.uuid_v4 PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(),
 ticket_id atelier.uuid_v4 NOT NULL UNIQUE REFERENCES atelier.tickets(id), received_at timestamptz NOT NULL DEFAULT now(), actor_id atelier.uuid_v4 NOT NULL REFERENCES atelier.users(id), UNIQUE(id,ticket_id)
);
CREATE TABLE atelier.inspections (
 id atelier.uuid_v4 PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(),
 return_id atelier.uuid_v4 NOT NULL, ticket_id atelier.uuid_v4 NOT NULL, allocation_id atelier.uuid_v4 NOT NULL,
 ticket_component_id atelier.uuid_v4 NOT NULL UNIQUE, returned_qty integer NOT NULL CHECK(returned_qty BETWEEN 0 AND 1000), condition_in atelier.piece_condition NOT NULL,
 FOREIGN KEY(return_id,ticket_id) REFERENCES atelier.returns(id,ticket_id), FOREIGN KEY(allocation_id,ticket_id) REFERENCES atelier.allocations(id,ticket_id),
 FOREIGN KEY(ticket_component_id,allocation_id) REFERENCES atelier.ticket_components(id,allocation_id)
);
CREATE TABLE atelier.incidents (
 id atelier.uuid_v4 PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(),
 return_id atelier.uuid_v4 NOT NULL, ticket_id atelier.uuid_v4 NOT NULL, allocation_id atelier.uuid_v4 NOT NULL, ticket_component_id atelier.uuid_v4,
 kind atelier.incident_kind NOT NULL, detail text NOT NULL CHECK(char_length(btrim(detail)) BETWEEN 1 AND 500), amount atelier.usd NOT NULL,
 FOREIGN KEY(return_id,ticket_id) REFERENCES atelier.returns(id,ticket_id), FOREIGN KEY(allocation_id,ticket_id) REFERENCES atelier.allocations(id,ticket_id),
 FOREIGN KEY(ticket_component_id,allocation_id) REFERENCES atelier.ticket_components(id,allocation_id),
 CHECK((kind='missing' AND ticket_component_id IS NOT NULL) OR kind<>'missing')
);
CREATE UNIQUE INDEX incident_no_duplicate ON atelier.incidents(return_id,allocation_id,kind,ticket_component_id) NULLS NOT DISTINCT;
CREATE TABLE atelier.settlements (
 id atelier.uuid_v4 PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(),
 return_id atelier.uuid_v4 NOT NULL UNIQUE REFERENCES atelier.returns(id), deposit_received atelier.usd NOT NULL, charges atelier.usd NOT NULL,
 retained atelier.usd NOT NULL, refunded atelier.usd NOT NULL, outstanding atelier.usd NOT NULL,
 approved_by atelier.uuid_v4 NOT NULL REFERENCES atelier.users(id), CHECK(retained=least(charges,deposit_received)),
 CHECK(retained+refunded=deposit_received AND retained+outstanding=charges), UNIQUE(id,return_id)
);
CREATE TABLE atelier.settlement_units (
 id atelier.uuid_v4 PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(),
 settlement_id atelier.uuid_v4 NOT NULL, return_id atelier.uuid_v4 NOT NULL, ticket_id atelier.uuid_v4 NOT NULL,
 allocation_id atelier.uuid_v4 NOT NULL UNIQUE, final_state atelier.physical_state NOT NULL CHECK(final_state<>'pendiente_inspeccion'),
 FOREIGN KEY(settlement_id,return_id) REFERENCES atelier.settlements(id,return_id), FOREIGN KEY(return_id,ticket_id) REFERENCES atelier.returns(id,ticket_id),
 FOREIGN KEY(allocation_id,ticket_id) REFERENCES atelier.allocations(id,ticket_id)
);
CREATE TABLE atelier.payment_receipts (
 id atelier.uuid_v4 PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(),
 ticket_id atelier.uuid_v4 NOT NULL REFERENCES atelier.tickets(id), receipt_reference text NOT NULL UNIQUE CHECK(receipt_reference ~ '^[A-Za-z0-9][A-Za-z0-9._/-]{0,63}$'),
 actor_id atelier.uuid_v4 NOT NULL REFERENCES atelier.users(id), UNIQUE(receipt_reference,ticket_id)
);
CREATE TABLE atelier.payments (
 id atelier.uuid_v4 PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(),
 ticket_id atelier.uuid_v4 NOT NULL REFERENCES atelier.tickets(id), kind atelier.payment_kind NOT NULL, amount atelier.usd NOT NULL CHECK(amount>0),
 actor_id atelier.uuid_v4 NOT NULL REFERENCES atelier.users(id), reference text NOT NULL UNIQUE CHECK(char_length(reference) BETWEEN 1 AND 150),
 receipt_reference text NOT NULL CHECK(receipt_reference ~ '^[A-Za-z0-9][A-Za-z0-9._/-]{0,63}$'), reversal_of atelier.uuid_v4 UNIQUE,
 UNIQUE(id,ticket_id), UNIQUE(receipt_reference,kind), FOREIGN KEY(receipt_reference,ticket_id) REFERENCES atelier.payment_receipts(receipt_reference,ticket_id), FOREIGN KEY(reversal_of,ticket_id) REFERENCES atelier.payments(id,ticket_id),
 CHECK((kind='reversal')=(reversal_of IS NOT NULL)), CHECK(id IS DISTINCT FROM reversal_of)
);
CREATE INDEX payment_ticket ON atelier.payments(ticket_id,created_at);
CREATE TABLE atelier.idempotency_keys (
 id atelier.uuid_v4 PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(),
 user_id atelier.uuid_v4 NOT NULL REFERENCES atelier.users(id), operation text NOT NULL CHECK(char_length(operation) BETWEEN 1 AND 100),
 key text NOT NULL CHECK(char_length(key) BETWEEN 1 AND 128), request_hash atelier.digest NOT NULL, result_id atelier.uuid_v4, result_status integer, result_snapshot jsonb,
 CHECK ((result_id IS NULL AND result_status IS NULL AND result_snapshot IS NULL) OR (result_id IS NOT NULL AND result_status IS NOT NULL AND result_status BETWEEN 200 AND 299 AND result_snapshot IS NOT NULL AND jsonb_typeof(result_snapshot)='object' AND octet_length(result_snapshot::text)<=2097152)),
 expires_at timestamptz NOT NULL CHECK(expires_at>created_at), UNIQUE(user_id,operation,key)
);
CREATE TABLE atelier.audit_logs (
 id atelier.uuid_v4 PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(),
 actor_id atelier.uuid_v4 REFERENCES atelier.users(id), action text NOT NULL CHECK(char_length(action) BETWEEN 1 AND 100),
 entity_type text NOT NULL CHECK(char_length(entity_type) BETWEEN 1 AND 80), entity_id atelier.uuid_v4,
 result text NOT NULL CHECK(result IN ('success','denied','failure')), request_id atelier.uuid_v4 NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT now(), safe_details jsonb NOT NULL DEFAULT '{}'::jsonb CHECK(jsonb_typeof(safe_details)='object' AND octet_length(safe_details::text)<=4096)
);
CREATE INDEX audit_time ON atelier.audit_logs(occurred_at DESC,id);
CREATE INDEX audit_actor ON atelier.audit_logs(actor_id,occurred_at DESC);
CREATE VIEW atelier.audit_summary AS SELECT id,actor_id,action,entity_type,entity_id,result,request_id,occurred_at FROM atelier.audit_logs;

-- Guardias de consistencia complementarias al FK, CHECK y EXCLUDE.
CREATE FUNCTION atelier.guard_allocation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,atelier AS $$
DECLARE unit atelier.units%ROWTYPE; original atelier.allocations%ROWTYPE; tariff atelier.tariff_versions%ROWTYPE; t atelier.tickets%ROWTYPE;
BEGIN
 IF TG_OP='UPDATE' THEN
  IF (NEW.id,NEW.ticket_id,NEW.unit_id,NEW.model_id,NEW.tariff_version_id,NEW.deposit,NEW.advance_pct,NEW.replaces_allocation_id,NEW.created_at) IS DISTINCT FROM (OLD.id,OLD.ticket_id,OLD.unit_id,OLD.model_id,OLD.tariff_version_id,OLD.deposit,OLD.advance_pct,OLD.replaces_allocation_id,OLD.created_at) THEN RAISE check_violation USING MESSAGE='allocation snapshot is immutable'; END IF;
  IF NEW.status<>OLD.status AND NOT ((OLD.status='reservado' AND NEW.status IN ('alquilado','cancelado','expirado')) OR (OLD.status='alquilado' AND NEW.status='devuelto')) THEN RAISE check_violation USING MESSAGE='invalid allocation transition'; END IF;
  IF (NEW.period,NEW.agreed_price) IS DISTINCT FROM (OLD.period,OLD.agreed_price) AND NOT (OLD.status='alquilado' AND NEW.status='alquilado' AND lower(NEW.period)=lower(OLD.period) AND upper(NEW.period)>upper(OLD.period) AND NEW.agreed_price>=OLD.agreed_price) THEN RAISE check_violation USING MESSAGE='invalid allocation extension'; END IF;
 END IF;
 SELECT * INTO t FROM atelier.tickets WHERE id=NEW.ticket_id;
 SELECT * INTO unit FROM atelier.units WHERE id=NEW.unit_id FOR UPDATE;
 SELECT * INTO tariff FROM atelier.tariff_versions WHERE id=NEW.tariff_version_id;
 IF TG_OP='INSERT' THEN
  IF NEW.status NOT IN ('reservado','alquilado') THEN RAISE check_violation USING MESSAGE='invalid initial allocation state'; END IF;
  IF NEW.period<>daterange(t.pickup_date,t.due_date+1,'[)') THEN RAISE check_violation USING MESSAGE='period differs from ticket'; END IF;
  IF NEW.replaces_allocation_id IS NULL AND NOT (SELECT active FROM atelier.models WHERE id=NEW.model_id) THEN RAISE check_violation USING MESSAGE='inactive model'; END IF;
  IF NEW.replaces_allocation_id IS NOT NULL THEN
   SELECT * INTO original FROM atelier.allocations WHERE id=NEW.replaces_allocation_id FOR UPDATE;
   IF original.status<>'cancelado' OR (NEW.ticket_id,NEW.model_id,NEW.tariff_version_id,NEW.period,NEW.agreed_price,NEW.deposit,NEW.advance_pct) IS DISTINCT FROM (original.ticket_id,original.model_id,original.tariff_version_id,original.period,original.agreed_price,original.deposit,original.advance_pct) THEN RAISE check_violation USING MESSAGE='invalid replacement snapshot'; END IF;
  ELSE
   IF NEW.tariff_version_id IS DISTINCT FROM (SELECT id FROM atelier.tariff_versions WHERE model_id=NEW.model_id AND valid_from<=(t.created_at AT TIME ZONE 'America/Guayaquil')::date ORDER BY valid_from DESC LIMIT 1) THEN RAISE check_violation USING MESSAGE='tariff not effective at confirmation'; END IF;
   IF tariff.deposit<>NEW.deposit OR tariff.advance_pct<>NEW.advance_pct OR NEW.agreed_price<>tariff.base_price+greatest(0,upper(NEW.period)-lower(NEW.period)-tariff.base_days)*tariff.extra_day THEN RAISE check_violation USING MESSAGE='invalid initial amount'; END IF;
  END IF;
 END IF;
 IF (TG_OP='INSERT' OR NEW.status IS DISTINCT FROM OLD.status) AND NEW.status IN ('reservado','alquilado') THEN
  IF unit.physical_state<>'disponible' OR (unit.last_return_date IS NOT NULL AND lower(NEW.period)<=unit.last_return_date) THEN RAISE check_violation USING MESSAGE='unit unavailable'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_allocation BEFORE INSERT OR UPDATE ON atelier.allocations FOR EACH ROW EXECUTE FUNCTION atelier.guard_allocation();
CREATE FUNCTION atelier.snapshot_component_terms() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,atelier,pg_temp AS $$
DECLARE copied integer; expected integer;
BEGIN
 IF NEW.replaces_allocation_id IS NULL THEN
  INSERT INTO atelier.allocation_component_terms(allocation_id,unit_id,component_id,name_snapshot,expected_qty,replacement_cost)
   SELECT NEW.id,NEW.unit_id,id,name,expected_qty,replacement_cost FROM atelier.components WHERE unit_id=NEW.unit_id AND active;
 ELSE
  -- Reasignación exige compatibilidad exacta de términos por nombre y cantidad.
  INSERT INTO atelier.allocation_component_terms(allocation_id,unit_id,component_id,name_snapshot,expected_qty,replacement_cost)
   SELECT NEW.id,NEW.unit_id,c.id,old.name_snapshot,old.expected_qty,old.replacement_cost
   FROM atelier.allocation_component_terms old JOIN atelier.components c ON c.unit_id=NEW.unit_id AND c.active AND c.name=old.name_snapshot AND c.expected_qty=old.expected_qty
   WHERE old.allocation_id=NEW.replaces_allocation_id;
  GET DIAGNOSTICS copied=ROW_COUNT;
  SELECT count(*) INTO expected FROM atelier.allocation_component_terms WHERE allocation_id=NEW.replaces_allocation_id;
  IF copied<>expected OR copied<>(SELECT count(*) FROM atelier.components WHERE unit_id=NEW.unit_id AND active) THEN RAISE check_violation USING MESSAGE='incompatible replacement component terms'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER snapshot_component_terms AFTER INSERT ON atelier.allocations FOR EACH ROW EXECUTE FUNCTION atelier.snapshot_component_terms();
CREATE FUNCTION atelier.guard_delivered_component() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,atelier AS $$
DECLARE terms atelier.allocation_component_terms%ROWTYPE;
BEGIN
 SELECT * INTO terms FROM atelier.allocation_component_terms WHERE allocation_id=NEW.allocation_id AND component_id=NEW.component_id;
 IF NEW.delivered_qty>terms.expected_qty OR NEW.name_snapshot<>terms.name_snapshot OR NEW.replacement_cost<>terms.replacement_cost THEN RAISE check_violation USING MESSAGE='delivery differs from confirmed terms'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_delivered_component BEFORE INSERT ON atelier.ticket_components FOR EACH ROW EXECUTE FUNCTION atelier.guard_delivered_component();
CREATE FUNCTION atelier.guard_ticket() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,atelier AS $$
BEGIN
 IF (NEW.id,NEW.customer_id,NEW.operator_id,NEW.pickup_date,NEW.created_at) IS DISTINCT FROM (OLD.id,OLD.customer_id,OLD.operator_id,OLD.pickup_date,OLD.created_at) THEN RAISE check_violation USING MESSAGE='immutable ticket fields'; END IF;
 IF NEW.version<>OLD.version+1 THEN RAISE check_violation USING MESSAGE='version must increment'; END IF;
 IF NEW.status<>OLD.status AND NOT ((OLD.status='reservado' AND NEW.status IN ('alquilado','cancelado','expirado')) OR (OLD.status='alquilado' AND NEW.status='en_inspeccion') OR (OLD.status='en_inspeccion' AND NEW.status='liquidado')) THEN RAISE check_violation USING MESSAGE='invalid ticket transition'; END IF;
 IF NEW.due_date<>OLD.due_date AND NOT (OLD.status='alquilado' AND NEW.status='alquilado' AND NEW.due_date>OLD.due_date AND OLD.due_date>=(now() AT TIME ZONE 'America/Guayaquil')::date) THEN RAISE check_violation USING MESSAGE='invalid due date change'; END IF;
 IF OLD.delivered_at IS NOT NULL AND NEW.delivered_at IS DISTINCT FROM OLD.delivered_at THEN RAISE check_violation USING MESSAGE='delivery instant is immutable'; END IF;
 IF OLD.closed_at IS NOT NULL AND NEW.closed_at IS DISTINCT FROM OLD.closed_at THEN RAISE check_violation USING MESSAGE='closing instant is immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_ticket BEFORE UPDATE ON atelier.tickets FOR EACH ROW EXECUTE FUNCTION atelier.guard_ticket();
CREATE FUNCTION atelier.guard_return() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,atelier AS $$
DECLARE t atelier.tickets%ROWTYPE;
BEGIN
 SELECT * INTO t FROM atelier.tickets WHERE id=NEW.ticket_id FOR UPDATE;
 IF t.status<>'alquilado' OR NEW.received_at<t.delivered_at THEN RAISE check_violation USING MESSAGE='return requires delivered ticket'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_return BEFORE INSERT ON atelier.returns FOR EACH ROW EXECUTE FUNCTION atelier.guard_return();
CREATE FUNCTION atelier.guard_settlement() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,atelier AS $$
DECLARE t atelier.tickets%ROWTYPE; deposit_net numeric; incident_sum numeric;
BEGIN
 SELECT t0.* INTO t FROM atelier.tickets t0 JOIN atelier.returns r ON r.ticket_id=t0.id WHERE r.id=NEW.return_id FOR UPDATE OF t0;
 IF t.status<>'en_inspeccion' THEN RAISE check_violation USING MESSAGE='settlement requires inspected return'; END IF;
 SELECT COALESCE(sum(p.amount),0) INTO deposit_net FROM atelier.payments p WHERE p.ticket_id=t.id AND p.kind='deposit_received' AND NOT EXISTS(SELECT 1 FROM atelier.payments r WHERE r.reversal_of=p.id);
 SELECT COALESCE(sum(amount),0) INTO incident_sum FROM atelier.incidents WHERE return_id=NEW.return_id;
 IF NEW.deposit_received<>deposit_net OR NEW.charges<>incident_sum THEN RAISE check_violation USING MESSAGE='settlement must reconcile receipts and incidents'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_settlement BEFORE INSERT ON atelier.settlements FOR EACH ROW EXECUTE FUNCTION atelier.guard_settlement();
CREATE FUNCTION atelier.guard_model_version() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,atelier AS $$
BEGIN
 IF NEW.version<>OLD.version+1 THEN RAISE check_violation USING MESSAGE='version must increment'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_model_version BEFORE UPDATE ON atelier.models FOR EACH ROW EXECUTE FUNCTION atelier.guard_model_version();
CREATE TRIGGER guard_unit_version BEFORE UPDATE ON atelier.units FOR EACH ROW EXECUTE FUNCTION atelier.guard_model_version();
CREATE TRIGGER guard_user_version BEFORE UPDATE ON atelier.users FOR EACH ROW EXECUTE FUNCTION atelier.guard_model_version();
CREATE FUNCTION atelier.guard_used_token() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,atelier AS $$
BEGIN
 IF OLD.used_at IS NOT NULL AND NEW.used_at IS DISTINCT FROM OLD.used_at THEN RAISE check_violation USING MESSAGE='token consumption irreversible'; END IF;
 IF OLD.used_at IS NULL AND NEW.used_at IS NOT NULL AND OLD.expires_at<=now() THEN RAISE check_violation USING MESSAGE='token expired'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_reset_token BEFORE UPDATE ON atelier.reset_tokens FOR EACH ROW EXECUTE FUNCTION atelier.guard_used_token();
CREATE TRIGGER guard_reauth_token BEFORE UPDATE ON atelier.reauth_tokens FOR EACH ROW EXECUTE FUNCTION atelier.guard_used_token();
CREATE FUNCTION atelier.guard_session() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,atelier AS $$
BEGIN
 IF OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS DISTINCT FROM OLD.revoked_at THEN RAISE check_violation USING MESSAGE='revocation irreversible'; END IF;
 IF NEW.last_seen<OLD.last_seen OR (NEW.last_seen>OLD.last_seen AND (OLD.revoked_at IS NOT NULL OR OLD.expires_at<=now())) THEN RAISE check_violation USING MESSAGE='invalid session touch'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_session BEFORE UPDATE ON atelier.sessions FOR EACH ROW EXECUTE FUNCTION atelier.guard_session();
CREATE FUNCTION atelier.guard_inspection() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,atelier AS $$
BEGIN
 IF NEW.returned_qty>(SELECT delivered_qty FROM atelier.ticket_components WHERE id=NEW.ticket_component_id) THEN RAISE check_violation USING MESSAGE='returned quantity exceeds delivered'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_inspection BEFORE INSERT ON atelier.inspections FOR EACH ROW EXECUTE FUNCTION atelier.guard_inspection();
CREATE FUNCTION atelier.guard_payment() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,atelier AS $$
BEGIN
 PERFORM 1 FROM atelier.tickets WHERE id=NEW.ticket_id FOR UPDATE;
 IF NEW.kind IN ('advance','deposit_received','deposit_refunded','deposit_retained') AND EXISTS(SELECT 1 FROM atelier.payments p WHERE p.ticket_id=NEW.ticket_id AND p.kind=NEW.kind AND NOT EXISTS(SELECT 1 FROM atelier.payments r WHERE r.reversal_of=p.id)) THEN RAISE unique_violation USING MESSAGE='a non-reversed payment of this kind already exists'; END IF;
 IF NEW.kind='reversal' AND NOT EXISTS(SELECT FROM atelier.payments WHERE id=NEW.reversal_of AND ticket_id=NEW.ticket_id AND amount=NEW.amount AND kind<>'reversal') THEN RAISE check_violation USING MESSAGE='reversal must match original payment'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_payment BEFORE INSERT ON atelier.payments FOR EACH ROW EXECUTE FUNCTION atelier.guard_payment();
CREATE FUNCTION atelier.guard_idempotency() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,atelier AS $$
BEGIN
 IF OLD.result_id IS NOT NULL AND (NEW.result_id,NEW.result_status,NEW.result_snapshot) IS DISTINCT FROM (OLD.result_id,OLD.result_status,OLD.result_snapshot) THEN RAISE check_violation USING MESSAGE='idempotency outcome is immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_idempotency BEFORE UPDATE ON atelier.idempotency_keys FOR EACH ROW EXECUTE FUNCTION atelier.guard_idempotency();
-- Caducidad sin parámetro manipulable, invocada por servicio (mantiene anticipo pendiente).
CREATE FUNCTION atelier.expire_reservations() RETURNS integer LANGUAGE plpgsql SET search_path=pg_catalog,atelier AS $$
DECLARE count_expired integer;
BEGIN
 WITH expired AS (
  UPDATE atelier.tickets SET status='expirado',closed_at=now(),version=version+1 WHERE status='reservado' AND pickup_date<(now() AT TIME ZONE 'America/Guayaquil')::date RETURNING id
 ), allocations_expired AS (
  UPDATE atelier.allocations SET status='expirado' WHERE ticket_id IN(SELECT id FROM expired) AND status='reservado' RETURNING id
 ), audited AS (
  INSERT INTO atelier.audit_logs(id,action,entity_type,entity_id,result,request_id,safe_details)
   SELECT gen_random_uuid(),'reservation.expire','ticket',id,'success',gen_random_uuid(),'{"source":"system"}' FROM expired
 ) SELECT count(*) INTO count_expired FROM expired;
 RETURN count_expired;
END $$;
-- Rotación atómica: invocación solo tras autenticar y bloquear usuario por API.
CREATE FUNCTION atelier.revoke_user_sessions(p_user uuid) RETURNS integer LANGUAGE plpgsql SET search_path=pg_catalog,atelier AS $$
DECLARE n integer;
BEGIN
 UPDATE atelier.sessions SET revoked_at=now() WHERE user_id=p_user AND revoked_at IS NULL;
 GET DIAGNOSTICS n=ROW_COUNT; RETURN n;
END $$;
-- Limpieza restringida a propietario (NO EXECUTE al runtime). Conserva ventana operacional 7 días.
CREATE FUNCTION atelier.purge_expired_auth() RETURNS integer LANGUAGE plpgsql SET search_path=pg_catalog,atelier AS $$
DECLARE n integer;
BEGIN
 DELETE FROM atelier.reauth_tokens WHERE expires_at<now()-interval '7 days' OR session_id IN(SELECT id FROM atelier.sessions WHERE expires_at<now()-interval '7 days' OR revoked_at<now()-interval '7 days');
 DELETE FROM atelier.reset_tokens WHERE expires_at<now()-interval '7 days';
 DELETE FROM atelier.sessions WHERE expires_at<now()-interval '7 days' OR revoked_at<now()-interval '7 days';
 GET DIAGNOSTICS n=ROW_COUNT; RETURN n;
END $$;
COMMIT;
