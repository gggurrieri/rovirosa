-- Pruebas del aviso de mails de acceso: anotar sin sesión (con topes), la regla mail_caido
-- (abre con un mail fallado, no se repite, se resuelve cuando sale uno) y que no se mezcle
-- con la regla general de «flujo roto».
-- Base con: stub_supabase.sql (pg_net y Vault simulados) → migraciones → seed → reloj fijo.
\set ON_ERROR_STOP 1
\set secreto 'ssssssssssssssssssssssssssssssssssssssss'
insert into vault.decrypted_secrets values ('notificaciones_secreto', repeat('s', 40));

-- 1. Sin sesión se anota con el secreto del servidor; sin él o con otro, nada; lo inválido se
--    ignora sin error; no guarda empresa ni quién
set role anon;
select public.registrar_flujo_mail(null, 10, 'error_servidor');
select public.registrar_flujo_mail('otro-secreto-cualquiera-de-40-letras-xxxx', 10, 'error_servidor');
select public.registrar_flujo_mail(:'secreto', 900, 'ok');
select public.registrar_flujo_mail(:'secreto', 10, 'cualquiera');
select public.registrar_flujo_mail(:'secreto', 10, 'ok', 'Código con espacios');
select public.registrar_flujo_mail(:'secreto', 99999999, 'rechazado', 'over_email_send_rate_limit');
reset role;
do $$ begin
  if (select count(*) from public.eventos_flujo where flujo = 'mail_acceso') <> 2 then
    raise exception 'FALLA 1: se anotaron % mails (esperaba 2)', (select count(*) from public.eventos_flujo where flujo = 'mail_acceso');
  end if;
  if exists (select 1 from public.eventos_flujo where flujo = 'mail_acceso' and (empresa_id is not null or quien is not null or rol is not null)) then
    raise exception 'FALLA 1: el mail quedó atado a una empresa o persona';
  end if;
  if not exists (select 1 from public.eventos_flujo where flujo = 'mail_acceso' and ms = 600000 and codigo = 'over_email_send_rate_limit') then
    raise exception 'FALLA 1: no recortó el tiempo o no guardó el código';
  end if;
  raise notice 'OK 1: solo el servidor (con el secreto) anota el resultado del mail, sin empresa ni persona';
end $$;

-- 2. Sin sesión no se lee la tabla ni se ven las reglas; con sesión, registrar_flujo no acepta mails
set role anon;
do $$ begin
  begin
    perform count(*) from public.eventos_flujo;
    raise exception 'FALLA 2: anon lee eventos_flujo';
  exception when insufficient_privilege then null;
  end;
  begin
    perform * from public.salud_problemas();
    raise exception 'FALLA 2: anon ve las reglas';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
insert into auth.users (id, email) values ('aaaaaaaa-0000-4000-8000-000000000001', 'dueno@demo.com') on conflict do nothing;
insert into public.perfiles (user_id, empresa_id, nombre, rol, activo)
values ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'Dueño demo', 'dueno', true)
on conflict do nothing;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
select public.registrar_flujo('mail_acceso', 10, 'error_servidor');
reset role;
do $$ begin
  if (select count(*) from public.eventos_flujo where flujo = 'mail_acceso') <> 2 then
    raise exception 'FALLA 2: registrar_flujo (con sesión) anotó un mail';
  end if;
  raise notice 'OK 2: sin sesión no se lee nada, y el flujo con sesión no acepta mails';
end $$;

-- 3. Un mail fallado abre el aviso una sola vez; los rechazos (tope de Supabase) no cuentan
insert into vault.decrypted_secrets values ('telegram_token', '123:SECRETO'), ('telegram_chat_id', '555');
do $$ begin
  if exists (select 1 from public.salud_problemas() where clave = 'mail_caido') then
    raise exception 'FALLA 3: avisa sin ningún mail fallado';
  end if;
end $$;
set role anon;
select public.registrar_flujo_mail(:'secreto', 650, 'error_servidor', 'unexpected_failure');
reset role;
select public.salud_evaluar();
select public.salud_evaluar();
do $$ begin
  if (select count(*) from public.alertas_salud where clave = 'mail_caido') <> 1 then
    raise exception 'FALLA 3: no abrió el aviso o lo abrió dos veces';
  end if;
  if (select count(*) from public.avisos_telegram where texto like 'TrakRoad · 🔴 No salen los mails de acceso%1 falló%') <> 1 then
    raise exception 'FALLA 3: Telegram no recibió el aviso una sola vez: %', (select string_agg(texto, ' | ') from public.avisos_telegram);
  end if;
  raise notice 'OK 3: un mail fallado avisa una sola vez por Telegram';
end $$;

-- 4. Sigue abierto aunque pase el tiempo sin pedidos; se resuelve cuando sale un mail
update public.eventos_flujo set en = now() - interval '3 hours' where flujo = 'mail_acceso';
update public.alertas_salud set desde = now() - interval '3 hours' where clave = 'mail_caido';
select public.salud_evaluar();
do $$ begin
  if exists (select 1 from public.alertas_salud where clave = 'mail_caido' and resuelta_en is not null) then
    raise exception 'FALLA 4: se dio por resuelto sin que saliera ningún mail';
  end if;
end $$;
set role anon;
select public.registrar_flujo_mail(:'secreto', 700, 'ok');
reset role;
select public.salud_evaluar();
do $$ begin
  if not exists (select 1 from public.alertas_salud where clave = 'mail_caido' and resuelta_en is not null) then
    raise exception 'FALLA 4: salió un mail y el aviso sigue abierto';
  end if;
  if not exists (select 1 from public.avisos_telegram where texto like 'TrakRoad · ✅ Resuelto%No salen los mails de acceso%') then
    raise exception 'FALLA 4: no avisó que se resolvió';
  end if;
  raise notice 'OK 4: el aviso sigue hasta que sale un mail, y avisa que se resolvió';
end $$;

-- 5. Un fallo seguido de un mail que sale no avisa; muchos fallos no duplican con «flujo roto»
set role anon;
select public.registrar_flujo_mail(:'secreto', 500, 'error_servidor', 'unexpected_failure');
select public.registrar_flujo_mail(:'secreto', 500, 'ok');
reset role;
do $$ begin
  if exists (select 1 from public.salud_problemas() where clave = 'mail_caido') then
    raise exception 'FALLA 5: avisa aunque el último mail salió';
  end if;
end $$;
set role anon;
select public.registrar_flujo_mail(:'secreto', 500, 'error_servidor', 'unexpected_failure') from generate_series(1, 6);
reset role;
do $$ begin
  -- Recién resuelto: no se vuelve a abrir por 3 horas (nadie llena Telegram abriendo y cerrando)
  if exists (select 1 from public.salud_problemas() where clave = 'mail_caido') then
    raise exception 'FALLA 5: se volvió a abrir enseguida de resolverse';
  end if;
  update public.alertas_salud set resuelta_en = now() - interval '4 hours' where clave = 'mail_caido';
  if not exists (select 1 from public.salud_problemas() where clave = 'mail_caido') then
    raise exception 'FALLA 5: no avisa con 6 mails fallados';
  end if;
  if exists (select 1 from public.salud_problemas() where clave = 'flujo_roto:mail_acceso') then
    raise exception 'FALLA 5: avisa dos veces (también como flujo roto)';
  end if;
  if public.nombre_flujo('mail_acceso') <> 'Mails de acceso (contraseña y alta)' or public.umbral_flujo_ms('mail_acceso') <> 6000 then
    raise exception 'FALLA 5: nombre o umbral del flujo';
  end if;
  raise notice 'OK 5: un fallo aislado no avisa, no reabre por 3 horas y no duplica el aviso de flujo roto';
end $$;

-- 6. Tope global: 60 por hora (llenar la tabla llamando a mano no pasa de ahí); al llegar,
--    aviso leve; el tiempo de los mails (lo informa quien llama) no dispara «lento»
set role anon;
select public.registrar_flujo_mail(:'secreto', 600000, 'ok') from generate_series(1, 80);
reset role;
do $$ begin
  if (select count(*) from public.eventos_flujo where flujo = 'mail_acceso' and en > now() - interval '1 hour') <> 60 then
    raise exception 'FALLA 6: hay % mails en la última hora (tope 60)',
      (select count(*) from public.eventos_flujo where flujo = 'mail_acceso' and en > now() - interval '1 hour');
  end if;
  if not exists (select 1 from public.salud_problemas() where clave = 'mail_tope') then
    raise exception 'FALLA 6: no avisa que la medición de mails está saturada';
  end if;
  if exists (select 1 from public.salud_problemas() where clave = 'flujo_lento:mail_acceso') then
    raise exception 'FALLA 6: el tiempo informado de los mails dispara «lento»';
  end if;
  raise notice 'OK 6: tope de 60 mails por hora con aviso de saturación, y sin aviso de lentitud';
end $$;
