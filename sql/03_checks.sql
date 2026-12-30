\set ON_ERROR_STOP on
-- Prueba de contrato SQL. Solo BD nueva desechable. No datos reales.
-- Ejecutar mediante conexión autenticada app_runtime después de 00,01,02.
BEGIN;
DO $$ BEGIN IF session_user<>'app_runtime' THEN RAISE EXCEPTION 'Conectar realmente como app_runtime'; END IF; END $$;
DO $$
DECLARE u uuid; c uuid; m uuid; a uuid; b uuid; rep uuid; tr uuid; ticket uuid; ticket2 uuid; key uuid; component uuid; delivered uuid; r uuid; result uuid; d date := (CURRENT_TIMESTAMP AT TIME ZONE 'America/Guayaquil')::date;
BEGIN
 -- DB01: UUID v4 y dominio USD.
 INSERT INTO atelier.users(username,password_hash,role) VALUES ('test_staff','$argon2id$fixture-no-login','empleado') RETURNING id INTO u;
 IF substring(u::text from 15 for 1) <> '4' OR substring(u::text from 20 for 1) !~ '^[89ab]$' THEN RAISE EXCEPTION 'DB01 UUID v4'; END IF;
 BEGIN INSERT INTO atelier.customers(id,name,phone) VALUES ('00000000-0000-0000-0000-000000000000','Prueba','0000000000'); RAISE EXCEPTION 'DB01 aceptó UUID inválido'; EXCEPTION WHEN check_violation THEN NULL; END;
 INSERT INTO atelier.customers(name,phone) VALUES ('Prueba','0000000000') RETURNING id INTO c;
 INSERT INTO atelier.models(name,category) VALUES ('Modelo ficticio','Prueba') RETURNING id INTO m;
 INSERT INTO atelier.units(model_id,sku,size) VALUES(m,'TEST-A','M') RETURNING id INTO a;
 INSERT INTO atelier.units(model_id,sku,size) VALUES(m,'TEST-B','M') RETURNING id INTO b;
 INSERT INTO atelier.units(model_id,sku,size,physical_state) VALUES(m,'TEST-R','M','en_reparacion') RETURNING id INTO rep;
 INSERT INTO atelier.components(unit_id,name,expected_qty,condition,replacement_cost) VALUES (a,'Pieza ficticia',1,'bueno',35) RETURNING id INTO component;
 BEGIN INSERT INTO atelier.tariff_versions(model_id,valid_from,base_days,base_price,extra_day,late_day,cleaning,repair,advance_pct,deposit,author_id) VALUES(m,d,2,-1,5,2,0,0,30,30,u); RAISE EXCEPTION 'DB01 aceptó negativo'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN INSERT INTO atelier.tariff_versions(model_id,valid_from,base_days,base_price,extra_day,late_day,cleaning,repair,advance_pct,deposit,author_id) VALUES(m,d,2,'NaN',5,2,0,0,30,30,u); RAISE EXCEPTION 'DB01 aceptó NaN'; EXCEPTION WHEN check_violation THEN NULL; END;
 INSERT INTO atelier.tariff_versions(model_id,valid_from,base_days,base_price,extra_day,late_day,cleaning,repair,advance_pct,deposit,author_id) VALUES(m,d-1,2,15,5,2,0,0,30,30,u) RETURNING id INTO tr;
 INSERT INTO atelier.tickets(customer_id,operator_id,pickup_date,due_date,status) VALUES(c,u,d,d+2,'reservado') RETURNING id INTO ticket;
 INSERT INTO atelier.allocations(ticket_id,unit_id,model_id,period,status,tariff_version_id,agreed_price,deposit,advance_pct) VALUES(ticket,a,m,daterange(d,d+3,'[)'),'reservado',tr,20,30,30);
 IF (SELECT round(sum(agreed_price*advance_pct/100),2) FROM atelier.allocations WHERE ticket_id=ticket) <> 6.00 THEN RAISE EXCEPTION 'DB03 anticipo'; END IF;
 IF (SELECT sum(agreed_price+deposit)-round(sum(agreed_price*advance_pct/100),2) FROM atelier.allocations WHERE ticket_id=ticket) <>44.00 THEN RAISE EXCEPTION 'DB03 saldo'; END IF;
 INSERT INTO atelier.tickets(customer_id,operator_id,pickup_date,due_date,status) VALUES(c,u,d+2,d+4,'reservado') RETURNING id INTO ticket2;
 BEGIN INSERT INTO atelier.allocations(ticket_id,unit_id,model_id,period,status,tariff_version_id,agreed_price,deposit,advance_pct) VALUES(ticket2,a,m,daterange(d+2,d+5,'[)'),'reservado',tr,20,30,30); RAISE EXCEPTION 'DB02 solapamiento aceptado'; EXCEPTION WHEN exclusion_violation THEN NULL; END;
 INSERT INTO atelier.allocations(ticket_id,unit_id,model_id,period,status,tariff_version_id,agreed_price,deposit,advance_pct) VALUES(ticket2,b,m,daterange(d+2,d+5,'[)'),'reservado',tr,20,30,30);
 BEGIN INSERT INTO atelier.allocations(ticket_id,unit_id,model_id,period,status,tariff_version_id,agreed_price,deposit,advance_pct) VALUES(ticket2,rep,m,daterange(d+2,d+5,'[)'),'reservado',tr,20,30,30); RAISE EXCEPTION 'DB02 unidad reparación aceptada'; EXCEPTION WHEN check_violation THEN NULL; END;
 -- DB04: nueva tarifa tiene efecto hacia adelante; contrato no se modifica.
 INSERT INTO atelier.tariff_versions(model_id,valid_from,base_days,base_price,extra_day,late_day,cleaning,repair,advance_pct,deposit,author_id) VALUES(m,d,2,25,5,2,0,0,0,30,u);
 IF (SELECT base_price FROM atelier.tariff_versions WHERE model_id=m AND valid_from<=d ORDER BY valid_from DESC LIMIT 1) <>25.00 THEN RAISE EXCEPTION 'DB04 vigencia'; END IF;
 IF (SELECT agreed_price FROM atelier.allocations WHERE ticket_id=ticket AND unit_id=a) <>20.00 THEN RAISE EXCEPTION 'DB04 histórico'; END IF;
 -- Registro de cobro y una clave idempotente: no pueden duplicarse.
 INSERT INTO atelier.payment_receipts(ticket_id,receipt_reference,actor_id) VALUES(ticket,'fixture-receipt',u);
 INSERT INTO atelier.payments(ticket_id,kind,amount,actor_id,reference,receipt_reference) VALUES(ticket,'advance',6,u,'fixture-line-1','fixture-receipt');
 BEGIN INSERT INTO atelier.payments(ticket_id,kind,amount,actor_id,reference,receipt_reference) VALUES(ticket,'advance',6,u,'fixture-line-1','fixture-receipt'); RAISE EXCEPTION 'DB04 pago duplicado'; EXCEPTION WHEN unique_violation THEN NULL; END;
 INSERT INTO atelier.idempotency_keys(user_id,operation,key,request_hash,result_id,result_status,result_snapshot,expires_at) VALUES(u,'tickets.create','fixture-operation',repeat('a',64),ticket,201,'{"status":"reservado"}',now()+interval '1 day');
 BEGIN INSERT INTO atelier.idempotency_keys(user_id,operation,key,request_hash,result_id,result_status,result_snapshot,expires_at) VALUES(u,'tickets.create','partial-status',repeat('c',64),ticket,NULL,'{"status":"reservado"}',now()+interval '1 day'); RAISE EXCEPTION 'DB04 resultado incompleto'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN INSERT INTO atelier.idempotency_keys(user_id,operation,key,request_hash,result_id,result_status,result_snapshot,expires_at) VALUES(u,'tickets.create','fixture-operation',repeat('b',64),ticket2,201,'{"status":"reservado"}',now()+interval '1 day'); RAISE EXCEPTION 'DB04 clave duplicada'; EXCEPTION WHEN unique_violation THEN NULL; END;
 -- DB05: depósito e incidencias; el límite de retención se hace explícito en settlement.
 BEGIN INSERT INTO atelier.returns(ticket_id,actor_id) VALUES(ticket,u); RAISE EXCEPTION 'DB05 devolución previa entrega'; EXCEPTION WHEN check_violation THEN NULL; END;
 SELECT id INTO delivered FROM atelier.allocations WHERE ticket_id=ticket AND unit_id=a;
 UPDATE atelier.components SET replacement_cost=100,active=false WHERE id=component;
 UPDATE atelier.units SET version=version+1 WHERE id=a;
 IF (SELECT replacement_cost FROM atelier.allocation_component_terms WHERE allocation_id=delivered AND component_id=component)<>35 THEN RAISE EXCEPTION 'DB04 cambió precio pieza congelado'; END IF;
 UPDATE atelier.tickets SET status='alquilado',delivered_at=now(),version=version+1 WHERE id=ticket;
 UPDATE atelier.allocations SET status='alquilado' WHERE id=delivered;
 INSERT INTO atelier.ticket_components(allocation_id,unit_id,component_id,name_snapshot,delivered_qty,condition_out,replacement_cost) VALUES(delivered,a,component,'Pieza ficticia',1,'bueno',35) RETURNING id INTO result;
 INSERT INTO atelier.payment_receipts(ticket_id,receipt_reference,actor_id) VALUES(ticket,'fixture-delivery',u);
 INSERT INTO atelier.payments(ticket_id,kind,amount,actor_id,reference,receipt_reference) VALUES(ticket,'rent',14,u,'fixture-rent','fixture-delivery'),(ticket,'deposit_received',30,u,'fixture-deposit','fixture-delivery');
 INSERT INTO atelier.returns(ticket_id,actor_id) VALUES(ticket,u) RETURNING id INTO r;
 UPDATE atelier.allocations SET status='devuelto' WHERE id=delivered;
 UPDATE atelier.units SET physical_state='pendiente_inspeccion',last_return_date=d,version=version+1 WHERE id=a;
 UPDATE atelier.tickets SET status='en_inspeccion',version=version+1 WHERE id=ticket;
 INSERT INTO atelier.inspections(return_id,ticket_id,allocation_id,ticket_component_id,returned_qty,condition_in) VALUES(r,ticket,delivered,result,0,'faltante');
 INSERT INTO atelier.incidents(return_id,ticket_id,allocation_id,ticket_component_id,kind,detail,amount) VALUES(r,ticket,delivered,result,'missing','Pieza de prueba faltante',35);
 INSERT INTO atelier.settlements(return_id,deposit_received,charges,retained,refunded,outstanding,approved_by) VALUES(r,30,35,30,0,5,u);
 BEGIN INSERT INTO atelier.settlements(return_id,deposit_received,charges,retained,refunded,outstanding,approved_by) VALUES(r,30,35,35,0,0,u); RAISE EXCEPTION 'DB05 retención excesiva'; EXCEPTION WHEN check_violation THEN NULL; END;
 IF NOT EXISTS (SELECT 1 FROM atelier.settlements WHERE return_id=r AND retained=30 AND outstanding=5) THEN RAISE EXCEPTION 'DB05 montos'; END IF;
 INSERT INTO atelier.settlement_units(settlement_id,return_id,ticket_id,allocation_id,final_state) SELECT id,r,ticket,delivered,'en_reparacion' FROM atelier.settlements WHERE return_id=r;
 INSERT INTO atelier.payment_receipts(ticket_id,receipt_reference,actor_id) VALUES(ticket,'fixture-settle',u);
 INSERT INTO atelier.payments(ticket_id,kind,amount,actor_id,reference,receipt_reference) VALUES(ticket,'deposit_retained',30,u,'fixture-retain','fixture-settle');
 UPDATE atelier.units SET physical_state='en_reparacion',version=version+1 WHERE id=a;
 UPDATE atelier.tickets SET status='liquidado',closed_at=now(),version=version+1 WHERE id=ticket;
 BEGIN INSERT INTO atelier.allocation_component_terms(allocation_id,unit_id,component_id,name_snapshot,expected_qty,replacement_cost) VALUES(delivered,a,component,'Pieza ficticia',1,1); RAISE EXCEPTION 'DB06 inserción directa términos'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN UPDATE atelier.idempotency_keys SET result_snapshot='{}' WHERE user_id=u; RAISE EXCEPTION 'DB04 alteró resultado idempotente'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN INSERT INTO atelier.payment_receipts(ticket_id,receipt_reference,actor_id) VALUES(ticket2,'fixture-settle',u); RAISE EXCEPTION 'DB04 recibo repetido'; EXCEPTION WHEN unique_violation THEN NULL; END;
 -- DB08: sesión web, rotación de CSRF y revocación irreversible, reautenticación un solo uso.
 INSERT INTO atelier.sessions(user_id,token_hash,client,csrf_hash,expires_at) VALUES(u,repeat('a',64),'web',repeat('b',64),now()+interval '8 hours') RETURNING id INTO key;
 UPDATE atelier.sessions SET csrf_hash=repeat('c',64) WHERE id=key;
 IF (SELECT csrf_hash FROM atelier.sessions WHERE id=key)<>repeat('c',64) THEN RAISE EXCEPTION 'DB08 csrf no actualizado'; END IF;
 INSERT INTO atelier.reauth_tokens(session_id,digest,expires_at,purpose) VALUES(key,repeat('d',64),now()+interval '5 minutes','createTariff');
 UPDATE atelier.reauth_tokens SET used_at=now() WHERE session_id=key;
 BEGIN UPDATE atelier.reauth_tokens SET used_at=NULL WHERE session_id=key; RAISE EXCEPTION 'DB08 token reutilizable'; EXCEPTION WHEN check_violation THEN NULL; END;
 PERFORM atelier.revoke_user_sessions(u);
 BEGIN UPDATE atelier.sessions SET revoked_at=NULL WHERE id=key; RAISE EXCEPTION 'DB08 revocación reversible'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN PERFORM atelier.purge_expired_auth(); RAISE EXCEPTION 'DB08 limpieza runtime'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF pg_has_role(current_user,'migraciones','MEMBER') THEN RAISE EXCEPTION 'DB06 membresía'; END IF;
 IF EXISTS(SELECT 1 FROM pg_class o JOIN pg_namespace n ON n.oid=o.relnamespace WHERE n.nspname='atelier' AND pg_get_userbyid(o.relowner)='app_runtime') THEN RAISE EXCEPTION 'DB06 propiedad no autorizada'; END IF;
 IF NOT has_schema_privilege(current_user,'atelier','USAGE') THEN RAISE EXCEPTION 'DB06 falta USAGE de atelier'; END IF;
 IF has_schema_privilege(current_user,'public','CREATE') OR has_schema_privilege(current_user,'atelier','CREATE') OR has_database_privilege(current_user,current_database(),'CREATE') OR has_database_privilege(current_user,current_database(),'TEMP') THEN RAISE EXCEPTION 'DB06 creación heredada PUBLIC'; END IF;
 -- DB06: ACL append-only; bitácora de proyección mínima, nunca detalle bruto.
 INSERT INTO atelier.audit_logs(actor_id,action,entity_type,entity_id,result,request_id,safe_details) VALUES(u,'fixture','ticket',ticket,'success',gen_random_uuid(),'{"event":"test"}');
 IF NOT EXISTS(SELECT 1 FROM atelier.audit_summary WHERE entity_id=ticket) THEN RAISE EXCEPTION 'DB06 no lectura vista'; END IF;
 BEGIN PERFORM safe_details FROM atelier.audit_logs; RAISE EXCEPTION 'DB06 permitió leer detalle bruto'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN UPDATE atelier.audit_logs SET action='changed'; RAISE EXCEPTION 'DB06 permitió UPDATE'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN DELETE FROM atelier.audit_logs; RAISE EXCEPTION 'DB06 permitió DELETE'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN TRUNCATE atelier.audit_logs; RAISE EXCEPTION 'DB06 permitió TRUNCATE'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN UPDATE atelier.tariff_versions SET base_price=1; RAISE EXCEPTION 'DB06 permitió alterar tarifa'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN EXECUTE 'ALTER TABLE atelier.users ADD COLUMN invalid_column text'; RAISE EXCEPTION 'DB06 permitió ALTER'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN EXECUTE 'DROP TABLE atelier.audit_logs'; RAISE EXCEPTION 'DB06 permitió DROP'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN EXECUTE 'CREATE TABLE atelier.invalid_table(id int)'; RAISE EXCEPTION 'DB06 permitió CREATE'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN EXECUTE 'CREATE TEMP TABLE invalid_table(id int)'; RAISE EXCEPTION 'DB06 permitió TEMP'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN EXECUTE 'SET ROLE migraciones'; RAISE EXCEPTION 'DB06 permitió SET ROLE'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF has_table_privilege(current_user,'atelier.audit_logs','INSERT WITH GRANT OPTION') THEN RAISE EXCEPTION 'DB06 grant option'; END IF;
 RAISE NOTICE 'DB01-DB06 y DB08 OK (UUID, moneda, exclusión, tarifa, ant., idempotencia, liquidación, auditoría/ACL, sesión)';
END $$;
ROLLBACK;
