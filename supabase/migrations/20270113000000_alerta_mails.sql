-- =============================================================================
-- TrakRoad · Aviso por Telegram cuando no salen los mails de acceso
--   Los mails de «Olvidé mi contraseña» y de confirmar el alta los manda Supabase por
--   SMTP (hoy Resend). Si el SMTP falla, la pantalla igual dice «te mandamos el mail»
--   (a propósito: así nadie averigua qué emails tienen usuario). Sin este aviso, una
--   caída solo se descubre cuando alguien dice «no me llegó nada».
--   1. Flujo nuevo «mail_acceso» en eventos_flujo: el servidor anota cada pedido de mail
--      con su resultado (ok, error_servidor o rechazado), sin el email ni quién lo pidió.
--   2. registrar_flujo_mail: la llama el servidor de la app desde pantallas sin sesión, con la
--      clave pública + el secreto del servidor (el mismo de las notificaciones: vive en el
--      Vault y en Netlify, nunca en el navegador). Sin el secreto no anota nada: nadie puede
--      inventar avisos ni taparlos llamando a mano. Topes globales de 60 por hora y 300 por
--      día por si el secreto se filtrara.
--   3. Regla «mail_caido»: con un solo mail fallado en la última hora sin uno que salga
--      después, aviso grave. Son pocos mails por semana: no se espera a juntar 5 intentos
--      como en el resto de los flujos. Se resuelve cuando sale el siguiente mail.
--   Por las dudas (si el secreto se filtrara): después de resolverse,
--   mail_caido no se vuelve a abrir por 3 horas (así no se puede llenar Telegram abriendo y
--   cerrando); el tiempo de los mails no dispara «lento» (lo informa quien llama); y si se
--   llena el tope de la hora, un aviso leve dice que la medición está saturada.
--   Límite conocido: Supabase contesta «ok» sin mandar nada cuando el email no tiene usuario
--   (recuperar) o ya está confirmado (alta); el servidor descarta el alta repetida, pero un
--   pedido de recuperación con un email sin usuario cuenta como mail que salió.
-- Se puede volver a correr sin error.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Flujo nuevo
-- -----------------------------------------------------------------------------
do $$
declare c text;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.eventos_flujo'::regclass and contype = 'c'
             and pg_get_constraintdef(oid) like '%flujo%login%' loop
    execute format('alter table public.eventos_flujo drop constraint %I', c);
  end loop;
end $$;
alter table public.eventos_flujo add constraint eventos_flujo_flujo_check
  check (flujo in ('login', 'desbloqueo_llave', 'cargar_viaje', 'registrar_cobro', 'recordatorio',
                   'entrega_link', 'foto_link', 'mail_acceso'));

create or replace function public.nombre_flujo(p_flujo text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_flujo
    when 'login' then 'Iniciar sesión'
    when 'desbloqueo_llave' then 'Desbloquear con Face ID'
    when 'cargar_viaje' then 'Cargar viaje'
    when 'registrar_cobro' then 'Registrar cobro'
    when 'recordatorio' then 'Recordatorio de cobro'
    when 'entrega_link' then 'Entrega con el link del chofer'
    when 'foto_link' then 'Fotos con el link del chofer'
    when 'mail_acceso' then 'Mails de acceso (contraseña y alta)'
    else p_flujo
  end
$$;

-- Mandar un mail por SMTP tarda más que leer la base.
create or replace function public.umbral_flujo_ms(p_flujo text)
returns int
language sql
immutable
set search_path = ''
as $$
  select case p_flujo
    when 'login' then 3000
    when 'desbloqueo_llave' then 5000
    when 'entrega_link' then 8000
    when 'foto_link' then 8000
    when 'mail_acceso' then 6000
    else 2000
  end
$$;

-- -----------------------------------------------------------------------------
-- 2. Anotar un pedido de mail (sin sesión: «Olvidé mi contraseña» y «Crear usuario»)
-- -----------------------------------------------------------------------------
create or replace function public.registrar_flujo_mail(p_secreto text, p_ms int, p_resultado text, p_codigo text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Datos que no corresponden: se ignoran sin error (medir nunca rompe la acción)
  if not public.secreto_notificaciones_valido(p_secreto)
     or p_resultado is null or p_resultado not in ('ok', 'error_servidor', 'rechazado')
     or (p_codigo is not null and p_codigo !~ '^[a-z0-9_]{1,60}$') then
    return;
  end if;
  -- Topes globales: dos pedidos a la vez no pasan juntos el tope.
  perform pg_advisory_xact_lock(hashtext('eventos_flujo:mail_acceso'));
  if (select count(*) from public.eventos_flujo e
      where e.flujo = 'mail_acceso' and e.en > now() - interval '1 hour') >= 60
     or (select count(*) from public.eventos_flujo e
         where e.flujo = 'mail_acceso' and e.en > now() - interval '1 day') >= 300 then
    return;
  end if;
  insert into public.eventos_flujo (flujo, ms, resultado, codigo)
  values ('mail_acceso', least(greatest(coalesce(p_ms, 0), 0), 600000), p_resultado, p_codigo);
end;
$$;
revoke execute on function public.registrar_flujo_mail(text, int, text, text) from public;
grant  execute on function public.registrar_flujo_mail(text, int, text, text) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. Reglas: las de antes (sin los mails en «flujo roto») + mail_caido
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
  mails as (
    select count(*) filter (where e.resultado = 'error_servidor') as fallados,
           max(e.en) filter (where e.resultado = 'error_servidor') as ultimo_error,
           max(e.en) filter (where e.resultado = 'ok') as ultimo_ok
    from public.eventos_flujo e
    where e.flujo = 'mail_acceso' and e.en > now() - interval '1 hour'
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
  where f.intentos >= 5 and f.errores * 5 > f.intentos and f.flujo <> 'mail_acceso'
  union all
  select 'mail_caido', 'grave',
         format('🔴 No salen los mails de acceso (contraseña y alta): %s %s en la última hora. '
                'Revisá Supabase → Authentication → Emails → SMTP y el registro de Auth',
                m.fallados, case when m.fallados = 1 then 'falló' else 'fallaron' end)
  from mails m
  where m.fallados >= 1 and (m.ultimo_ok is null or m.ultimo_ok < m.ultimo_error)
    and not exists (select 1 from public.alertas_salud a
                    where a.clave = 'mail_caido' and a.resuelta_en > now() - interval '3 hours')
  union all
  select 'mail_tope', 'leve',
         '🟠 Llegó al tope de mails anotados por hora (60): puede ser abuso, y mientras dure no se ven las fallas de los mails'
  where (select count(*) from public.eventos_flujo e where e.flujo = 'mail_acceso' and e.en > now() - interval '1 hour') >= 60
  union all
  select 'flujo_lento:' || f.flujo, 'leve',
         format('🟠 Lento: "%s" tarda %s s (3 de cada 4 veces; lo normal es menos de %s s)',
                public.nombre_flujo(f.flujo), to_char(f.p75 / 1000.0, 'FM990.0'), public.umbral_flujo_ms(f.flujo) / 1000)
  from flujos f
  where f.oks >= 5 and f.p75 > public.umbral_flujo_ms(f.flujo) and f.flujo <> 'mail_acceso'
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
  if p_clave = 'mail_caido' then
    -- Sigue hasta que sale un mail después de abrirse el aviso (aunque pasen horas sin
    -- pedidos: «no salen» es cierto hasta que uno salga). Para probarlo: pedir un mail.
    return not exists (
      select 1 from public.eventos_flujo e
      where e.flujo = 'mail_acceso' and e.resultado = 'ok'
        and e.en > (select a.desde from public.alertas_salud a where a.clave = 'mail_caido' and a.resuelta_en is null)
    );
  end if;
  if p_clave = 'mail_tope' then
    return (select count(*) from public.eventos_flujo e where e.flujo = 'mail_acceso' and e.en > now() - interval '1 hour') >= 45;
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
