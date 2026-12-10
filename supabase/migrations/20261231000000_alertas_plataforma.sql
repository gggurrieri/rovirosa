-- =============================================================================
-- TrakRoad · Más alertas para soporte
--   1. Cuota del plan: aviso cuando la base o los archivos (fotos) pasan el 80 % del límite.
--      Los límites son datos (plataforma_config): al pasar al plan pago se cambian acá.
--   2. Cobranza quieta: una empresa real con 3 o más clientes vencidos (pasada la segunda
--      etapa de recordatorios) sin ningún recordatorio en 7 días. Es plata que se escapa.
--   3. Historial: 30 días de alertas y los últimos mensajes a Telegram con su resultado.
--   4. «Probar Telegram»: soporte (Face ID reciente) manda un mensaje de prueba.
--   5. Las preguntas del asistente (texto libre, puede traer datos personales) se leen con
--      Face ID de la última hora; si no, se ve el tema y la fecha, sin el texto.
-- Se puede volver a correr sin error.
-- =============================================================================

alter table public.plataforma_config
  add column if not exists limite_base_mb int not null default 500 check (limite_base_mb > 0),
  add column if not exists limite_archivos_mb int not null default 1024 check (limite_archivos_mb > 0);

-- -----------------------------------------------------------------------------
-- 1. Uso del plan (solo lo usan otras funciones de la base)
-- -----------------------------------------------------------------------------
create or replace function public.uso_plataforma()
returns table (base_mb int, base_limite_mb int, archivos_mb int, archivos_limite_mb int)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_archivos bigint := 0;
begin
  begin
    execute $q$select coalesce(sum((o.metadata ->> 'size')::bigint), 0) from storage.objects o
               where jsonb_typeof(o.metadata -> 'size') = 'number'$q$ into v_archivos;
  exception when others then
    v_archivos := 0; -- sin Storage (pruebas) o sin permiso
  end;
  return query
  select (pg_database_size(current_database()) / 1048576)::int, c.limite_base_mb,
         (v_archivos / 1048576)::int, c.limite_archivos_mb
  from public.plataforma_config c;
end;
$$;
revoke execute on function public.uso_plataforma() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. Cobranza quieta: clientes vencidos (pasada la etapa 2) sin recordatorio hace 7 días
-- -----------------------------------------------------------------------------
create or replace function public.cobranza_quieta()
returns table (empresa_id uuid, nombre text, clientes int)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id, e.nombre, count(*)::int
  from public.v_cobranza c
  join public.empresas e on e.id = c.empresa_id
  where not e.es_prueba
    and c.etapa >= 2
    and (c.ultimo_en is null or c.ultimo_en < now() - interval '7 days')
  group by e.id, e.nombre
$$;
revoke execute on function public.cobranza_quieta() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Reglas: las de antes + cuota + cobranza quieta
-- -----------------------------------------------------------------------------
create or replace function public.salud_problemas()
returns table (clave text, gravedad text, texto text)
language sql
stable
security definer
set search_path = ''
as $$
  with
  ultimos as (
    select c.objetivo, c.estado, row_number() over (partition by c.objetivo order by c.en desc) as n
    from public.chequeos_salud c
    where c.estado <> 'pendiente' and c.en > now() - interval '1 hour'
  ),
  caidos as (
    select u.objetivo from ultimos u where u.n <= 2
    group by u.objetivo having count(*) = 2 and bool_and(u.estado = 'error')
  ),
  flujos as (
    select e.flujo,
           count(*) filter (where e.resultado in ('ok', 'error_servidor')) as intentos,
           count(*) filter (where e.resultado = 'error_servidor') as errores,
           count(*) filter (where e.resultado = 'ok') as oks,
           percentile_cont(0.75) within group (order by e.ms) filter (where e.resultado = 'ok') as p75
    from public.eventos_flujo e
    where e.en > now() - interval '1 hour'
    group by e.flujo
  ),
  uso as (select * from public.uso_plataforma())
  select 'chequeo_detenido', 'grave', '🔴 El chequeo automático no corre hace más de 25 minutos: sin él no llegan avisos'
  where not exists (select 1 from public.chequeos_salud c where c.estado <> 'pendiente' and c.en > now() - interval '25 minutes')
    and exists (select 1 from public.chequeos_salud)
  union all
  select 'app_caida', 'grave', '🔴 La app no responde (2 chequeos seguidos fallaron)'
  where exists (select 1 from caidos where objetivo = 'app')
  union all
  select 'base_caida', 'grave', '🔴 La base de datos no responde: la app abre pero no puede leer ni guardar'
  where exists (select 1 from caidos where objetivo = 'salud') and not exists (select 1 from caidos where objetivo = 'app')
  union all
  select 'flujo_roto:' || f.flujo, 'grave',
         format('🔴 Falla "%s": %s de %s intentos con error en la última hora', public.nombre_flujo(f.flujo), f.errores, f.intentos)
  from flujos f
  where f.intentos >= 5 and f.errores * 5 > f.intentos
  union all
  select 'flujo_lento:' || f.flujo, 'leve',
         format('🟠 Lento: "%s" tarda %s s (3 de cada 4 veces; lo normal es menos de %s s)',
                public.nombre_flujo(f.flujo), to_char(f.p75 / 1000.0, 'FM990.0'), public.umbral_flujo_ms(f.flujo) / 1000)
  from flujos f
  where f.oks >= 5 and f.p75 > public.umbral_flujo_ms(f.flujo)
  union all
  select 'cuota_base', 'leve',
         format('🟠 La base usa %s MB de %s MB (%s %%): pasá al plan pago antes de que se llene', u.base_mb, u.base_limite_mb,
                u.base_mb * 100 / u.base_limite_mb)
  from uso u where u.base_mb * 100 >= u.base_limite_mb * 80
  union all
  select 'cuota_archivos', 'leve',
         format('🟠 Las fotos usan %s MB de %s MB (%s %%): pasá al plan pago antes de que se llene', u.archivos_mb, u.archivos_limite_mb,
                u.archivos_mb * 100 / u.archivos_limite_mb)
  from uso u where u.archivos_mb * 100 >= u.archivos_limite_mb * 80
  union all
  -- Sin el nombre de la empresa: lo escribe cada empresa y va a Telegram (un tercero). El tablero
  -- lo agrega leyendo la clave.
  select 'cobranza_quieta:' || q.empresa_id, 'leve',
         format('🟠 Cobranza quieta: una empresa tiene %s clientes vencidos sin recordatorio hace más de 7 días', q.clientes)
  from public.cobranza_quieta() q where q.clientes >= 3
$$;
revoke execute on function public.salud_problemas() from public, anon, authenticated;

-- ¿Sigue? Para cerrar se pide más que para abrir (así no abre y cierra a cada rato).
create or replace function public.salud_sigue(p_clave text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_flujo text := split_part(p_clave, ':', 2);
  v_ultimo text;
  v_intentos int;
  v_errores int;
  v_oks int;
  v_p75 float;
  u record;
begin
  if p_clave = 'chequeo_detenido' then
    return not exists (select 1 from public.chequeos_salud c where c.estado <> 'pendiente' and c.en > now() - interval '25 minutes');
  end if;
  if p_clave in ('app_caida', 'base_caida') then
    select c.estado into v_ultimo from public.chequeos_salud c
    where c.objetivo = case p_clave when 'app_caida' then 'app' else 'salud' end
      and c.estado <> 'pendiente' and c.en > now() - interval '25 minutes'
    order by c.en desc limit 1;
    return v_ultimo is distinct from 'ok';
  end if;
  if p_clave in ('cuota_base', 'cuota_archivos') then
    -- Se resuelve por debajo del 75 %
    select * into u from public.uso_plataforma();
    return case p_clave when 'cuota_base' then u.base_mb * 100 >= u.base_limite_mb * 75
                        else u.archivos_mb * 100 >= u.archivos_limite_mb * 75 end;
  end if;
  if p_clave like 'cobranza_quieta:%' then
    -- Se resuelve con 1 o ningún cliente quieto
    return coalesce((select q.clientes from public.cobranza_quieta() q where q.empresa_id::text = v_flujo), 0) >= 2;
  end if;
  select count(*) filter (where e.resultado in ('ok', 'error_servidor')),
         count(*) filter (where e.resultado = 'error_servidor'),
         count(*) filter (where e.resultado = 'ok'),
         percentile_cont(0.75) within group (order by e.ms) filter (where e.resultado = 'ok')
  into v_intentos, v_errores, v_oks, v_p75
  from public.eventos_flujo e where e.flujo = v_flujo and e.en > now() - interval '1 hour';
  if p_clave like 'flujo_roto:%' then
    return v_oks < 3 or v_errores * 10 >= v_intentos;
  end if;
  if p_clave like 'flujo_lento:%' then
    return v_oks < 3 or v_p75 > public.umbral_flujo_ms(v_flujo) * 0.8;
  end if;
  return false;
end;
$$;
revoke execute on function public.salud_sigue(text) from public, anon, authenticated;

-- El nombre de la empresa de una alerta por empresa (solo para el tablero, nunca para Telegram).
create or replace function public.empresa_de_alerta(p_clave text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select e.nombre from public.empresas e
  where p_clave like 'cobranza_quieta:%' and e.id::text = split_part(p_clave, ':', 2)
$$;
revoke execute on function public.empresa_de_alerta(text) from public, anon, authenticated;

-- Nombres nuevos sin saltos de línea ni caracteres de control y con largo razonable (llegan al
-- resumen diario de Telegram). not valid: lo ya cargado no se revisa.
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'empresas_nombre_limpio') then
    alter table public.empresas add constraint empresas_nombre_limpio
      check (char_length(btrim(nombre)) between 1 and 80 and nombre !~ '[[:cntrl:]]') not valid;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 3. Tablero: + uso del plan, historial de 30 días y los últimos mensajes a Telegram
-- -----------------------------------------------------------------------------
create or replace function public.salud_plataforma()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_lentas jsonb := '[]'::jsonb;
  v_config boolean := false;
begin
  if not public.soy_admin_plataforma() then
    return null;
  end if;
  if not exists (
    select 1 from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) m where m ->> 'method' = 'passkey'
  ) then
    return jsonb_build_object('requiere_llave', true);
  end if;

  begin
    execute $q$
      select coalesce(jsonb_agg(x order by x.promedio_ms desc), '[]'::jsonb) from (
        select left(regexp_replace(s.query, '\s+', ' ', 'g'), 140) as consulta, s.calls as veces,
               round(s.mean_exec_time)::int as promedio_ms
        from extensions.pg_stat_statements s
        where s.calls >= 5 and s.toplevel and s.query ~* '^\s*(select|with|insert|update)\M' and s.query ~ '\$1'
          and s.query ~* '\m(public\.)?(viajes|items_viaje|pagos|v_items_saldo|clientes|gastos|metricas|buscar_viajes|adopcion_plataforma)\M'
        order by s.mean_exec_time desc limit 5
      ) x $q$ into v_lentas;
  exception when others then
    v_lentas := '[]'::jsonb;
  end;

  if to_regclass('vault.decrypted_secrets') is not null then
    execute $q$select count(*) = 2 from vault.decrypted_secrets where name in ('telegram_token', 'telegram_chat_id')$q$ into v_config;
  end if;

  return jsonb_build_object(
    'ahora', now(),
    'telegram_configurado', v_config,
    'ultimo_chequeo', (select max(en) from public.chequeos_salud where estado <> 'pendiente'),
    'horas', coalesce((
      select jsonb_agg(jsonb_build_object('hora', h.hora, 'total', h.total, 'ok', h.ok, 'ms', h.ms) order by h.hora)
      from (
        select date_trunc('hour', c.en) as hora, count(*) as total, count(*) filter (where c.estado = 'ok') as ok,
               round(percentile_cont(0.5) within group (order by c.ms) filter (where c.estado = 'ok'))::int as ms
        from public.chequeos_salud c
        where c.objetivo = 'app' and c.estado <> 'pendiente' and c.en > now() - interval '24 hours'
        group by 1
      ) h
    ), '[]'::jsonb),
    'abiertas', coalesce((
      select jsonb_agg(jsonb_build_object('clave', a.clave, 'gravedad', a.gravedad, 'texto', a.texto, 'desde', a.desde,
               'empresa', public.empresa_de_alerta(a.clave)) order by a.desde)
      from public.alertas_salud a where a.resuelta_en is null
    ), '[]'::jsonb),
    -- Historial: 30 días, hasta 50
    'recientes', coalesce((
      select jsonb_agg(jsonb_build_object('gravedad', a.gravedad, 'texto', a.texto, 'desde', a.desde, 'resuelta_en', a.resuelta_en,
               'empresa', public.empresa_de_alerta(a.clave)) order by a.desde desc)
      from (select * from public.alertas_salud where desde > now() - interval '30 days' order by desde desc limit 50) a
    ), '[]'::jsonb),
    'flujos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'flujo', f.flujo, 'intentos', f.intentos, 'errores', f.errores, 'rechazados', f.rechazados,
               'p75_ms', f.p75, 'umbral_ms', public.umbral_flujo_ms(f.flujo)) order by f.flujo)
      from (
        select e.flujo,
               count(*) filter (where e.resultado in ('ok', 'error_servidor')) as intentos,
               count(*) filter (where e.resultado = 'error_servidor') as errores,
               count(*) filter (where e.resultado = 'rechazado') as rechazados,
               round(percentile_cont(0.75) within group (order by e.ms) filter (where e.resultado = 'ok'))::int as p75
        from public.eventos_flujo e
        where e.en > now() - interval '7 days'
        group by e.flujo
      ) f
    ), '[]'::jsonb),
    'lentas', v_lentas,
    'ultimo_aviso', (
      select jsonb_build_object('en', t.en, 'enviado', t.enviado and t.entregado is not false, 'error', t.error)
      from public.avisos_telegram t order by t.en desc limit 1
    ),
    'uso', (select to_jsonb(u) from public.uso_plataforma() u),
    -- Últimos 10 mensajes: la primera línea (el resumen diario es largo) y si llegó
    'telegram', coalesce((
      select jsonb_agg(jsonb_build_object('en', t.en, 'texto', left(split_part(t.texto, E'\n', 1), 120),
               'estado', case when not t.enviado then 'no_salio' when t.entregado then 'llego'
                              when t.entregado is null then 'esperando' else 'no_llego' end,
               'error', t.error) order by t.en desc, t.id desc)
      from (select * from public.avisos_telegram order by en desc, id desc limit 10) t
    ), '[]'::jsonb)
  );
end;
$$;
revoke execute on function public.salud_plataforma() from public, anon;
grant  execute on function public.salud_plataforma() to authenticated;

-- -----------------------------------------------------------------------------
-- 4. Probar Telegram (como mucho uno por minuto)
-- -----------------------------------------------------------------------------
create or replace function public.probar_telegram()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ok boolean;
begin
  perform public.exigir_soporte_para_cambiar();
  -- Uno por minuto, haya salido o no, y sin carreras entre dos pedidos al mismo tiempo
  perform pg_advisory_xact_lock(hashtext('trakroad_probar_telegram'));
  if exists (select 1 from public.avisos_telegram where texto like 'TrakRoad · 🧪%' and en > now() - interval '1 minute') then
    raise exception 'Esperá un minuto antes de mandar otra prueba' using errcode = '22023';
  end if;
  v_ok := public.enviar_telegram('TrakRoad · 🧪 Mensaje de prueba: si lo ves, los avisos llegan.');
  insert into public.auditoria (empresa_id, tabla, registro_id, accion, despues)
  values (null, 'avisos_telegram', null, 'INSERT', jsonb_build_object('prueba', true, 'enviado', v_ok));
  return v_ok;
end;
$$;
revoke execute on function public.probar_telegram() from public, anon;
grant  execute on function public.probar_telegram() to authenticated;

-- -----------------------------------------------------------------------------
-- 5. Face ID reciente con plazo (15 minutos para cambiar, 60 para leer texto libre)
-- -----------------------------------------------------------------------------
create or replace function public.soporte_con_llave_hace(p_minutos int)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.soy_admin_plataforma() and exists (
    select 1 from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) m
    where m ->> 'method' = 'passkey'
      and jsonb_typeof(m -> 'timestamp') = 'number'
      and (m ->> 'timestamp')::numeric >= extract(epoch from now()) - least(greatest(coalesce(p_minutos, 15), 1), 60) * 60
  )
$$;
revoke execute on function public.soporte_con_llave_hace(int) from public, anon, authenticated;

create or replace function public.soporte_con_llave_reciente()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select public.soporte_con_llave_hace(15) $$;
revoke execute on function public.soporte_con_llave_reciente() from public, anon;
grant  execute on function public.soporte_con_llave_reciente() to authenticated;

create or replace function public.preguntas_plataforma(p_empresa uuid, p_limite int default 50)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limite int := least(greatest(coalesce(p_limite, 50), 1), 200);
  v_textos boolean := public.soporte_con_llave_hace(60);
begin
  if not public.soporte_con_llave() then
    return null;
  end if;
  return jsonb_build_object(
    'activo', public.funcion_activa_en(p_empresa, 'asistente_beta'),
    'desde', (select cambiado_en from public.funciones_empresa
              where empresa_id = p_empresa and funcion = 'asistente_beta' and activa),
    'total', (select count(*) from public.preguntas_asistente where empresa_id = p_empresa),
    'sin_vencer', (select count(*) from public.preguntas_asistente where texto is not null and en < now() - interval '91 days'),
    -- Sin Face ID de la última hora, el texto no sale de la base (el tema y la fecha sí)
    'textos_ocultos', not v_textos,
    'ultimas', coalesce((
      select jsonb_agg(jsonb_build_object('en', en, 'texto', case when v_textos then texto end,
               'clave', clave, 'via', via, 'ruta', ruta) order by en desc, id desc)
      from (select * from public.preguntas_asistente where empresa_id = p_empresa order by en desc, id desc limit v_limite) x
    ), '[]'::jsonb)
  );
end;
$$;
revoke execute on function public.preguntas_plataforma(uuid, int) from public, anon;
grant  execute on function public.preguntas_plataforma(uuid, int) to authenticated;
