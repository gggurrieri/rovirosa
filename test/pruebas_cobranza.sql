-- Pruebas de la cobranza escalonada: etapas por cliente, mensajes, llamadas del dueño y plazos.
-- Base con: stub_supabase.sql → stub_storage.sql → migraciones → seed.sql → reloj fijo (hoy = 25/11/2026).
-- En el seed (plazos 7, 15 y 30): Norte debe desde el 08/11 (17 días), Autos del Sur desde el
-- 18/11 (7 días), Rally Andino desde el 19/11 y Juan Pérez desde el 20/11.
\set ON_ERROR_STOP 1

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'dueno@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'chofer@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000003', 'otra@empresa.com'),
  ('aaaaaaaa-0000-4000-8000-000000000005', 'admin@demo.com')
on conflict do nothing;
insert into public.empresas (id, nombre) values ('00000000-0000-4000-8000-000000000002', 'Otra transportista') on conflict do nothing;
insert into public.perfiles (user_id, empresa_id, nombre, rol) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'Dueño demo', 'dueno'),
  ('aaaaaaaa-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', 'Chofer', 'chofer'),
  ('aaaaaaaa-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000002', 'Otra', 'dueno'),
  ('aaaaaaaa-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000001', 'Admin', 'administrativo')
on conflict do nothing;

-- Ids reales (buscados sin RLS): las pruebas de aislamiento los usan desde otra empresa.
create temp table r as
select (select id from public.clientes where nombre like 'Concesionaria Norte%') as norte,
       (select id from public.clientes where nombre like 'Autos del Sur%')      as sur,
       (select id from public.clientes where nombre like 'Juan Pérez%')         as juan;
grant select on r to authenticated;

create function pg_temp.espera_error(p_sql text, p_mensaje text, p_caso text) returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'FALLA %: no dio error (esperaba "%")', p_caso, p_mensaje;
exception when others then
  if sqlerrm like 'FALLA%' then raise; end if;
  if sqlerrm not like p_mensaje || '%' then
    raise exception 'FALLA %: rechazó por otro motivo: "%" (esperaba "%")', p_caso, sqlerrm, p_mensaje;
  end if;
end $$;
grant execute on all functions in schema pg_temp to authenticated;

set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';

do $$ begin
  if (select etapa from public.v_cobranza where cliente_id = (select norte from r)) <> 2
     or not (select pendiente from public.v_cobranza where cliente_id = (select norte from r))
     or (select saldo_ars from public.v_cobranza where cliente_id = (select norte from r)) <> 270000000 then
    raise exception 'FALLA 1: Norte %', (select row_to_json(v) from public.v_cobranza v where cliente_id = (select norte from r));
  end if;
  -- 7 días justos: como "vencido", el plazo se cumple pasado el día 7
  if (select etapa from public.v_cobranza where cliente_id = (select sur from r)) <> 0
     or (select pendiente from public.v_cobranza where cliente_id = (select sur from r)) then
    raise exception 'FALLA 1: Autos del Sur no debería tener recordatorio todavía';
  end if;
  if (select count(*) from public.v_cobranza where pendiente) <> 1 then raise exception 'FALLA 1: pendientes'; end if;
  raise notice 'OK 1: Norte (17 días) pide el 2.º recordatorio; Autos del Sur (7 días justos) todavía no';
end $$;

do $$ declare d jsonb; begin
  perform public.guardar_cobranza('Alias: demo.cobros', '', 'Hola {cliente}, seguimos esperando {total}. {datos}', 7, 15, 30);
  d := public.registrar_recordatorio((select norte from r));
  if (d ->> 'etapa')::int <> 2 or d ->> 'mensaje' not like 'Hola {cliente}, seguimos esperando%' then
    raise exception 'FALLA 2: %', d;
  end if;
  if (select etapa_hecha from public.v_cobranza where cliente_id = (select norte from r)) <> 2
     or (select pendiente from public.v_cobranza where cliente_id = (select norte from r))
     or (select ultimo_en from public.v_cobranza where cliente_id = (select norte from r)) is null then
    raise exception 'FALLA 2: no quedó hecho';
  end if;
  if (select etapa from public.recordatorios where cliente_id = (select norte from r)) <> 2
     or (select canal from public.recordatorios where cliente_id = (select norte from r)) <> 'whatsapp' then
    raise exception 'FALLA 2: registro';
  end if;
  raise notice 'OK 2: el 2.º recordatorio sale con el mensaje firme, queda anotado y deja de pedirse';
end $$;

do $$ declare d jsonb; begin
  -- El 1.er recordatorio usa el mensaje amable (vacío = el de siempre)
  d := public.registrar_recordatorio((select sur from r));
  if (d ->> 'etapa')::int <> 1 or d ->> 'mensaje' is not null then raise exception 'FALLA 3: %', d; end if;
  raise notice 'OK 3: antes del 2.º plazo el recordatorio es el 1.º, con el mensaje amable';
end $$;

do $$ begin
  -- Plazos más cortos: Norte pasa a "llamalo vos" y Juan (5 días) al 2.º recordatorio
  perform public.guardar_cobranza('Alias: demo.cobros', '', '', 2, 4, 16);
  if (select etapa from public.v_cobranza where cliente_id = (select norte from r)) <> 3
     or not (select pendiente from public.v_cobranza where cliente_id = (select norte from r)) then
    raise exception 'FALLA 4: Norte debería pedir la llamada';
  end if;
  if (select etapa from public.v_cobranza where cliente_id = (select juan from r)) <> 2 then raise exception 'FALLA 4: Juan'; end if;
  perform public.registrar_llamada((select norte from r));
  if (select pendiente from public.v_cobranza where cliente_id = (select norte from r))
     or (select etapa_hecha from public.v_cobranza where cliente_id = (select norte from r)) <> 3 then
    raise exception 'FALLA 4: la llamada no quedó';
  end if;
  -- Después de la llamada, un recordatorio por WhatsApp sale con el mensaje firme (etapa 2)
  if (public.registrar_recordatorio((select norte from r)) ->> 'etapa')::int <> 2 then raise exception 'FALLA 4: etapa después de llamar'; end if;
  raise notice 'OK 4: con plazos 2/4/16, Norte pide la llamada del dueño; "Ya lo llamé" la saca de la lista';
end $$;

reset role;
-- Un recordatorio de ANTES de la deuda actual no cuenta (por ejemplo, de un viaje ya pagado)
insert into public.recordatorios (empresa_id, cliente_id, enviado_en, etapa, canal)
values ('00000000-0000-4000-8000-000000000001', (select juan from r), '2026-11-01 12:00-03', 2, 'whatsapp');
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  if (select etapa_hecha from public.v_cobranza where cliente_id = (select juan from r)) <> 0
     or not (select pendiente from public.v_cobranza where cliente_id = (select juan from r)) then
    raise exception 'FALLA 5: contó un recordatorio viejo';
  end if;
  raise notice 'OK 5: un recordatorio anterior a la deuda más vieja no cuenta';
end $$;

do $$ begin
  perform pg_temp.espera_error($q$ select public.guardar_cobranza('', '', '', 15, 7, 30) $q$, 'Los plazos tienen que ir de menor a mayor', '6a');
  perform pg_temp.espera_error($q$ select public.guardar_cobranza('', '', '', 7, 15, 400) $q$, 'Los plazos tienen que ir de menor a mayor', '6b');
  perform pg_temp.espera_error($q$ select public.guardar_cobranza('', '', repeat('x', 1001), 7, 15, 30) $q$, 'new row for relation "empresas" violates check constraint', '6c');
  perform pg_temp.espera_error(
    $q$ insert into public.recordatorios (cliente_id, etapa, canal) values ((select juan from r), 3, 'whatsapp') $q$,
    'new row for relation "recordatorios" violates check constraint', '6d');
  raise notice 'OK 6: plazos desordenados, mensaje largo y etapa 3 por WhatsApp se rechazan';
end $$;

set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000005';
do $$ begin
  perform pg_temp.espera_error($q$ select public.guardar_cobranza('', '', '', 7, 15, 30) $q$, 'Solo el dueño', '7a');
  -- El administrativo sí ve la cobranza y registra recordatorios y llamadas
  if (select count(*) from public.v_cobranza) <> 4 then raise exception 'FALLA 7: admin no ve la cobranza'; end if;
  perform public.registrar_llamada((select juan from r));
  raise notice 'OK 7: el administrativo usa la cobranza pero no cambia los plazos';
end $$;

set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000002';
do $$ begin
  perform pg_temp.espera_error($q$ select public.registrar_llamada((select juan from r)) $q$, 'No tenés permiso', '8a');
  if (select count(*) from public.v_cobranza) <> 0 then raise exception 'FALLA 8: el chofer ve saldos'; end if;
  raise notice 'OK 8: el chofer no ve la cobranza ni registra llamadas';
end $$;

set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
do $$ begin
  if (select count(*) from public.v_cobranza) <> 0 then raise exception 'FALLA 9: otra empresa ve la cobranza'; end if;
  perform pg_temp.espera_error($q$ select public.registrar_llamada((select norte from r)) $q$, 'No se encontró el cliente', '9a');
  perform pg_temp.espera_error($q$ select public.registrar_recordatorio((select norte from r)) $q$, 'No se encontró el cliente', '9b');
  perform pg_temp.espera_error(
    $q$ insert into public.recordatorios (cliente_id, etapa, canal) values ((select norte from r), 3, 'llamada') $q$,
    'El cliente', '9c');
  perform public.guardar_cobranza('', '', '', 1, 2, 3);
  raise notice 'OK 9: otra empresa no ve ni registra la cobranza de Rovirosa con ids reales';
end $$;

reset role;
do $$ begin
  if (select recordatorio_1_dias from public.empresas where id = '00000000-0000-4000-8000-000000000001') <> 2 then
    raise exception 'FALLA 10: otra empresa cambió los plazos de Rovirosa';
  end if;
  if (select count(*) from public.auditoria where tabla = 'recordatorios') < 4 then raise exception 'FALLA 10: auditoría'; end if;
  raise notice 'OK 10: los plazos de cada empresa son propios y cada recordatorio queda en auditoría';
end $$;
