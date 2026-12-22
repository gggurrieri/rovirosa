-- =============================================================================
-- TrakRoad · Constancia al cliente por WhatsApp y mail (entrega 2)
--   1. constancia_envios: cada vez que alguien de la oficina toca «Mandar por WhatsApp» o
--      «Mandar por mail» (o «Ya la mandé» después de copiar el mail) queda una fila. Se anota al
--      tocar, igual que los recordatorios: no hay forma de saber si la persona tocó Enviar.
--      No guarda el número ni el mail de destino (solo si el link salió con destinatario): así no
--      se multiplican copias de datos personales que nunca se borran. Se escribe solo con
--      registrar_envio_constancia(); nada se borra; queda en la auditoría.
--   2. registrar_envio_constancia(): solo con el link de la constancia vigente (los botones
--      aparecen solo así) y que sea el MISMO que se abrió (p_token): si se generó otro mientras
--      tanto, 22023 «Ese link ya no sirve». NO renueva un link anulado o vencido (eso sigue siendo
--      «Link nuevo», renovar_link_constancia): devuelve 22023 y no anota. Con el link vigente deja
--      el mismo token (no rompe links ya mandados) y estira token_vence a hoy + 90 días, nunca más
--      allá de la fecha de la constancia + 180 días (y nunca lo acorta). La constancia se
--      bloquea (for update) mientras se anota: dos toques a la vez no se pisan. Doble toque del
--      mismo usuario y canal en 60 s: una sola fila. Tope: 30 envíos por constancia por día.
--   3. constancias_sin_mandar(): para el aviso de Inicio. Cuenta las no anuladas, con algún auto
--      vigente, sin ningún envío, entregadas en los últimos p_dias días (15) Y desde que se publicó
--      esta entrega (constancias_envio_desde(), fecha fija al aplicar la migración): si no, el
--      primer día saldrían como «sin mandar» todas las de antes.
--   4. guardar_contacto_cliente(): función angosta para «Cargar WhatsApp o mail» desde la
--      constancia. Toca solo whatsapp y email, y solo el campo que viene: null = no tocar,
--      '' = vaciar (así se puede borrar un mail viejo mal cargado). No pisa nombre, notas ni el
--      otro dato que alguien cambió mientras tanto. Con los permisos del usuario (RLS).
--   5. clientes.email con CHECK de formato (not valid: no rompe datos viejos, frena los nuevos).
--      Un mail como «x@y.com?bcc=otro@z.com» armaría un mailto: que copia a un tercero. La misma
--      regla está en la app (lib/envio-constancia.ts emailValido, también en la ficha): antes de la
--      @, letras, números y _ + ' - separados por puntos sueltos; después, etiquetas que no
--      empiezan ni terminan en guion, con al menos un punto y terminación de 2 letras o más.
--   6. datos_notificacion (copiada completa de 20270106000000): el aviso ✅ Auto entregado suma
--      «mandadas» = todas sus constancias ya tienen un envío (entonces no pide mandarlas).
-- Ninguna otra función de antes cambia. El link del chofer no ve ni puede llamar nada de esto.
-- Se puede volver a correr sin error.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Envíos de constancias
-- -----------------------------------------------------------------------------
create table if not exists public.constancia_envios (
  id               uuid primary key default gen_random_uuid(),
  empresa_id       uuid not null default public.mi_empresa() references public.empresas (id),
  constancia_id    uuid not null references public.constancias (id),
  canal            text not null check (canal in ('whatsapp', 'mail')),
  -- wa.me sin número = false. Sin copiar el número ni el mail (datos personales).
  con_destinatario boolean not null,
  enviado_por      uuid not null default auth.uid(),
  enviado_en       timestamptz not null default now()
);
create index if not exists constancia_envios_constancia on public.constancia_envios (constancia_id, enviado_en desc);
create index if not exists constancia_envios_empresa on public.constancia_envios (empresa_id, enviado_en desc);

alter table public.constancia_envios enable row level security;
drop policy if exists constancia_envios_select on public.constancia_envios;
create policy constancia_envios_select on public.constancia_envios for select to authenticated
  using (empresa_id = (select public.mi_empresa()) and (select public.puedo_editar()));
-- Sin políticas de insert/update/delete y sin permisos directos: solo con la función.
revoke all on public.constancia_envios from public, anon;
revoke insert, update, delete, truncate on public.constancia_envios from authenticated;
grant select on public.constancia_envios to authenticated;

-- La constancia tiene que ser de la misma empresa (como blindar_recordatorio).
create or replace function public.blindar_constancia_envio()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  perform public.verificar_misma_empresa('public.constancias', new.constancia_id, new.empresa_id, 'La constancia');
  return new;
end;
$$;
drop trigger if exists trg_blindar_constancia_envio on public.constancia_envios;
create trigger trg_blindar_constancia_envio before insert on public.constancia_envios
for each row execute function public.blindar_constancia_envio();

-- Sin token ni datos personales en la fila: se copia entera.
drop trigger if exists trg_aud_constancia_envios on public.constancia_envios;
create trigger trg_aud_constancia_envios after insert on public.constancia_envios
for each row execute function public.registrar_auditoria();

-- Desde cuándo cuentan las «sin mandar»: la fecha en que se aplicó esta migración. Se crea una
-- sola vez (si se vuelve a correr la migración, la fecha no cambia).
do $do$
begin
  if to_regprocedure('public.constancias_envio_desde()') is null then
    execute format($f$
      create function public.constancias_envio_desde()
      returns timestamptz
      language sql
      immutable
      set search_path = ''
      as $b$ select %L::timestamptz $b$
    $f$, now());
  end if;
end;
$do$;

-- -----------------------------------------------------------------------------
-- 2. Anotar un envío
-- -----------------------------------------------------------------------------
create or replace function public.registrar_envio_constancia(p_id uuid, p_canal text, p_con_destinatario boolean, p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_co       record;
  v_hoy      date := public.hoy_ar();
  v_vence    date;
  v_repetido boolean;
begin
  if not public.puedo_editar() then
    raise exception 'No tenés permiso para mandar constancias' using errcode = '42501';
  end if;
  if p_canal is null or p_canal not in ('whatsapp', 'mail') then
    raise exception 'Elegí cómo mandarla: WhatsApp o mail' using errcode = '22023';
  end if;
  -- Bloquea la constancia: dos toques a la vez se anotan de a uno (doble toque y tope, sin carreras).
  select co.id, co.empresa_id, co.numero, co.fecha, co.anulada_en, co.token, co.token_vence, co.token_anulado_en
  into v_co
  from public.constancias co
  where co.id = p_id and co.empresa_id = public.mi_empresa()
  for update;
  if not found then
    raise exception 'No se encontró la constancia' using errcode = 'P0002';
  end if;
  if v_co.anulada_en is not null then
    raise exception 'La constancia está anulada: no se puede mandar' using errcode = '22023';
  end if;
  -- Lo que se abrió en WhatsApp o el mail tiene que ser el link de ahora (si alguien generó uno
  -- nuevo mientras tanto, el que se mandó ya no anda).
  if p_token is distinct from v_co.token then
    raise exception 'Ese link ya no sirve: recargá la página' using errcode = '22023';
  end if;
  if v_co.token_anulado_en is not null or v_co.token_vence < v_hoy then
    raise exception 'El link venció: generá uno nuevo' using errcode = '22023';
  end if;

  -- Doble toque del mismo usuario por el mismo canal: una sola fila.
  select exists (
    select 1 from public.constancia_envios e
    where e.constancia_id = p_id and e.canal = p_canal and e.enviado_por = auth.uid()
      and e.enviado_en > now() - interval '60 seconds'
  ) into v_repetido;
  if not v_repetido then
    if (select count(*) from public.constancia_envios e
        where e.constancia_id = p_id and e.enviado_en > now() - interval '1 day') >= 30 then
      raise exception 'Esta constancia ya se mandó muchas veces hoy' using errcode = '22023';
    end if;
    insert into public.constancia_envios (empresa_id, constancia_id, canal, con_destinatario, enviado_por)
    values (v_co.empresa_id, p_id, p_canal, coalesce(p_con_destinatario, false), auth.uid());
  end if;

  -- El mismo link, que dure 90 días desde hoy, pero no más de 180 días desde la entrega (un link
  -- con DNI y firma no queda vivo para siempre de tanto reenviarlo). Nunca se acorta. El trigger de
  -- constancias audita sin copiar el token.
  v_vence := greatest(v_co.token_vence, least(v_hoy + 90, v_co.fecha + 180));
  if v_vence <> v_co.token_vence then
    update public.constancias set token_vence = v_vence where id = p_id;
  end if;
  return jsonb_build_object('numero', v_co.numero, 'token', v_co.token, 'token_vence', v_vence, 'anotado', not v_repetido);
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Constancias sin mandar (aviso de Inicio y filtro de Viajes)
-- -----------------------------------------------------------------------------
create or replace function public.constancias_sin_mandar(p_limite int default 5, p_dias int default 15)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_limite int := least(greatest(coalesce(p_limite, 5), 1), 20);
  v_dias   int := least(greatest(coalesce(p_dias, 15), 1), 60);
  v_r      jsonb;
begin
  if not public.puedo_editar() then
    raise exception 'No tenés permiso para ver las constancias' using errcode = '42501';
  end if;
  with pendientes as (
    select co.id, co.numero, co.viaje_id, v.numero as viaje_numero, c.nombre as cliente, co.entregado_en,
           c.whatsapp is not null as tiene_whatsapp, c.email is not null as tiene_email
    from public.constancias co
    join public.viajes v on v.id = co.viaje_id
    join public.clientes c on c.id = co.cliente_id
    -- (RLS ya deja solo las de la empresa; el filtro usa el índice constancias_empresa_entregado)
    where co.empresa_id = public.mi_empresa()
      and co.anulada_en is null
      and co.entregado_en >= greatest(public.constancias_envio_desde(), now() - make_interval(days => v_dias))
      and exists (select 1 from public.constancia_items ci where ci.constancia_id = co.id and not ci.anulado)
      and not exists (select 1 from public.constancia_envios e where e.constancia_id = co.id)
  )
  select jsonb_build_object(
    'total', (select count(*) from pendientes),
    'viajes', coalesce((
      select jsonb_agg(jsonb_build_object('viaje_id', x.viaje_id, 'numero', x.viaje_numero, 'constancias', x.n) order by x.ultima desc)
      from (select viaje_id, viaje_numero, count(*) as n, max(entregado_en) as ultima
            from pendientes group by viaje_id, viaje_numero order by max(entregado_en) desc limit 200) x), '[]'::jsonb),
    'constancias', coalesce((
      select jsonb_agg(to_jsonb(p) order by p.entregado_en desc)
      from (select * from pendientes order by entregado_en desc limit v_limite) p), '[]'::jsonb))
  into v_r;
  return v_r;
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Cargar el WhatsApp o el mail del cliente desde la constancia
-- -----------------------------------------------------------------------------
create or replace function public.guardar_contacto_cliente(p_cliente_id uuid, p_whatsapp text, p_email text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  -- null = no tocar; '' (o solo espacios) = vaciar
  v_whatsapp text := trim(p_whatsapp);
  v_email    text := lower(trim(p_email));
begin
  if not public.puedo_editar() then
    raise exception 'No tenés permiso para editar clientes' using errcode = '42501';
  end if;
  if p_whatsapp is null and p_email is null then
    raise exception 'Cargá un WhatsApp o un mail' using errcode = '22023';
  end if;
  if v_whatsapp <> '' and v_whatsapp !~ '^\+?[0-9]{8,19}$' then
    raise exception 'Revisá el WhatsApp: con característica, por ejemplo 11 5555 1234' using errcode = '22023';
  end if;
  if v_email <> '' and (length(v_email) > 254
     or v_email !~ '^[A-Za-z0-9_+''-]+(\.[A-Za-z0-9_+''-]+)*@([A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,}$') then
    raise exception 'Revisá el mail: tiene que ser como nombre@empresa.com' using errcode = '22023';
  end if;
  update public.clientes
  set whatsapp = case when p_whatsapp is null then whatsapp else nullif(v_whatsapp, '') end,
      email    = case when p_email is null then email else nullif(v_email, '') end
  where id = p_cliente_id;
  if not found then
    raise exception 'No se encontró el cliente' using errcode = 'P0002';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. Formato del mail del cliente (los datos nuevos; los viejos se revisan en la app)
-- -----------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'clientes_email_formato' and conrelid = 'public.clientes'::regclass) then
    alter table public.clientes add constraint clientes_email_formato
      check (email is null or (length(email) <= 254
             and email ~ '^[A-Za-z0-9_+''-]+(\.[A-Za-z0-9_+''-]+)*@([A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,}$')) not valid;
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. Aviso ✅ Auto entregado: si ya se mandaron todas sus constancias, no pide mandarlas
--    (copiada completa de 20270106000000; suma «mandadas»)
-- -----------------------------------------------------------------------------
create or replace function public.datos_notificacion(p_tipo text, p_empresa uuid, p_refs uuid[], p_datos jsonb, p_ocultar boolean)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case p_tipo
    when 'pago_recibido' then jsonb_build_object('pagos', coalesce((
      select jsonb_agg(case when p_ocultar then jsonb_build_object('cliente', c.nombre)
                            else jsonb_build_object('cliente', c.nombre, 'monto', p.monto_centavos, 'moneda', p.moneda) end
                       order by p.creado_en)
      from public.pagos p
      join public.clientes c on c.id = p.cliente_id and c.empresa_id = p.empresa_id
      where p.id = any (p_refs) and p.empresa_id = p_empresa and p.anulado_en is null), '[]'::jsonb))
    when 'auto_entregado' then jsonb_build_object('entregas', coalesce((
      select jsonb_agg(jsonb_build_object('viaje', x.numero, 'autos', x.autos) order by x.numero)
      from (select v.numero,
                   jsonb_agg(jsonb_build_object('dominio', ve.dominio, 'marca', ve.marca, 'modelo', ve.modelo)
                             order by ve.dominio nulls last, ve.marca) as autos
            from public.constancias k
            join public.viajes v on v.id = k.viaje_id and v.empresa_id = k.empresa_id
            join public.constancia_items ci on ci.constancia_id = k.id and not ci.anulado and ci.empresa_id = k.empresa_id
            join public.items_viaje it on it.id = ci.item_id and it.empresa_id = k.empresa_id
            left join public.vehiculos ve on ve.id = it.vehiculo_id and ve.empresa_id = k.empresa_id
            where k.id = any (p_refs) and k.empresa_id = p_empresa and k.anulada_en is null
            group by v.numero) x), '[]'::jsonb),
      -- Todas las constancias vigentes del aviso ya se le mandaron al cliente
      'mandadas', not exists (
        select 1 from public.constancias k
        where k.id = any (p_refs) and k.empresa_id = p_empresa and k.anulada_en is null
          and not exists (select 1 from public.constancia_envios e where e.constancia_id = k.id and e.empresa_id = k.empresa_id)))
    else case when p_ocultar then p_datos - 'montos' else p_datos end
  end
$$;
revoke execute on function public.datos_notificacion(text, uuid, uuid[], jsonb, boolean) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 7. Permisos
-- -----------------------------------------------------------------------------
revoke execute on function public.blindar_constancia_envio() from public, anon, authenticated;
revoke execute on function public.constancias_envio_desde() from public, anon;
revoke execute on function public.registrar_envio_constancia(uuid, text, boolean, text) from public, anon;
revoke execute on function public.constancias_sin_mandar(int, int) from public, anon;
revoke execute on function public.guardar_contacto_cliente(uuid, text, text) from public, anon;
grant  execute on function public.constancias_envio_desde() to authenticated;
grant  execute on function public.registrar_envio_constancia(uuid, text, boolean, text) to authenticated;
grant  execute on function public.constancias_sin_mandar(int, int) to authenticated;
grant  execute on function public.guardar_contacto_cliente(uuid, text, text) to authenticated;
