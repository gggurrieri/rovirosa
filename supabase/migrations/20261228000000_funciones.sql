-- =============================================================================
-- Funcionalidades por empresa (feature flags) para el backoffice
-- =============================================================================
-- Soporte prende o apaga cada funcionalidad por empresa, o la apaga para todas de golpe
-- (interruptor general, para cuando algo se rompe). Sin elección propia, vale el valor por
-- defecto del catálogo: así una empresa nueva arranca con lo básico y, más adelante, sirve
-- para armar planes. Una funcionalidad que depende de otra (combustible de gastos) se apaga
-- si se apaga aquella.
--
-- Al apagar, NO se borra nada: los datos quedan y vuelven a verse al prenderla.
-- La app esconde la pantalla y el menú (y el link directo da «no encontrado"); la base,
-- además, no deja guardar datos nuevos de una funcionalidad apagada (triggers), así que
-- tampoco se puede desde el link del chofer.
-- Solo soporte que entró con Face ID cambia los interruptores; todo queda en la auditoría.

-- -----------------------------------------------------------------------------
-- 1. Catálogo e interruptores (nadie los lee ni escribe directo: solo con funciones)
-- -----------------------------------------------------------------------------
create table if not exists public.funciones (
  clave           text primary key check (clave ~ '^[a-z_]{2,40}$'),
  nombre          text not null,
  descripcion     text not null,
  por_defecto     boolean not null,
  depende_de      text references public.funciones (clave),
  orden           int not null,
  apagada_global  boolean not null default false,
  cambiado_en     timestamptz,
  cambiado_por    uuid
);
alter table public.funciones enable row level security;
revoke all on public.funciones from public, anon, authenticated;

insert into public.funciones (clave, nombre, descripcion, por_defecto, depende_de, orden) values
  ('recordatorios', 'Recordatorios de cobro', 'Botón «Recordar» por WhatsApp y la cobranza escalonada.', true, null, 1),
  ('gastos', 'Gastos del viaje', 'Combustible, peajes y viáticos; el chofer los carga desde su link.', true, null, 2),
  ('combustible', 'Combustible esperado', 'Litros esperados contra cargados en cada viaje.', true, 'gastos', 3),
  ('ganancia', 'Ganancia real', 'Precio menos gastos y costos fijos, por viaje y por mes.', true, 'gastos', 4),
  ('mantenimiento', 'Mantenimiento', 'Service, vencimientos y reparaciones de cada unidad.', true, null, 5),
  ('constancia', 'Entrega con firma', 'Link del chofer para entregar cada auto con firma y DNI.', true, null, 6),
  ('fotos', 'Fotos de retiro y entrega', 'Fotos guiadas y ubicación al retirar y entregar.', true, 'constancia', 7),
  ('calendario_google', 'Calendario en Google', 'Los viajes en Google Calendar, iPhone u Outlook.', true, null, 8),
  ('asistente_beta', 'Asistente (beta)', 'Solo el dueño: pregunta con sus palabras y lo guardamos para aprender.', false, null, 9)
on conflict (clave) do nothing;

create table if not exists public.funciones_empresa (
  empresa_id    uuid not null references public.empresas (id),
  funcion       text not null references public.funciones (clave),
  activa        boolean not null,
  cambiado_en   timestamptz not null default now(),
  cambiado_por  uuid not null,
  primary key (empresa_id, funcion)
);
alter table public.funciones_empresa enable row level security;
revoke all on public.funciones_empresa from public, anon, authenticated;

-- ¿Está prendida para esa empresa? (y todas de las que depende). Desconocida: no.
create or replace function public.funcion_activa_en(p_empresa uuid, p_funcion text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with recursive cadena (clave, depende_de, n) as (
    select f.clave, f.depende_de, 1 from public.funciones f where f.clave = p_funcion
    union all
    select f.clave, f.depende_de, c.n + 1 from public.funciones f join cadena c on f.clave = c.depende_de where c.n < 5
  )
  select coalesce(bool_and(not f.apagada_global and coalesce(fe.activa, f.por_defecto)), false)
  from cadena c
  join public.funciones f on f.clave = c.clave
  left join public.funciones_empresa fe on fe.empresa_id = p_empresa and fe.funcion = c.clave
$$;
revoke execute on function public.funcion_activa_en(uuid, text) from public, anon, authenticated;

-- Las prendidas para la empresa de quien pide (la app esconde el resto).
create or replace function public.mis_funciones()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(f.clave order by f.orden), '{}')
  from public.funciones f
  where public.mi_empresa() is not null and public.funcion_activa_en(public.mi_empresa(), f.clave)
$$;
revoke execute on function public.mis_funciones() from public, anon;
grant  execute on function public.mis_funciones() to authenticated;

-- Las prendidas para la empresa de un link del chofer (sin sesión). Link inválido: null.
create or replace function public.funciones_por_link(p_token text)
returns text[]
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_link public.links_entrega%rowtype;
begin
  select * into v_link from public.link_para_gastos(p_token);
  if v_link.id is null then
    return null;
  end if;
  -- Solo lo que usa el link del chofer: no hace falta que vea el resto de la configuración.
  return (select coalesce(array_agg(f.clave order by f.orden), '{}') from public.funciones f
          where f.clave in ('constancia', 'fotos', 'gastos') and public.funcion_activa_en(v_link.empresa_id, f.clave));
end;
$$;
revoke execute on function public.funciones_por_link(text) from public;
grant  execute on function public.funciones_por_link(text) to anon, authenticated;

-- ¿Soporte que entró con Face ID? (el backoffice cruza empresas)
create or replace function public.soporte_con_llave()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.soy_admin_plataforma() and exists (
    select 1 from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) m
    where m ->> 'method' = 'passkey'
  )
$$;
revoke execute on function public.soporte_con_llave() from public, anon;
grant  execute on function public.soporte_con_llave() to authenticated;

-- Prende o apaga. p_empresa null: el interruptor general (todas las empresas).
create or replace function public.cambiar_funcion(p_empresa uuid, p_funcion text, p_activa boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_antes boolean;
begin
  if not public.soporte_con_llave() then
    raise exception 'Solo soporte de TrakRoad, entrando con Face ID' using errcode = '42501';
  end if;
  if p_activa is null or not exists (select 1 from public.funciones where clave = p_funcion) then
    raise exception 'Funcionalidad inválida' using errcode = '22023';
  end if;
  if p_empresa is null then
    select not apagada_global into v_antes from public.funciones where clave = p_funcion;
    update public.funciones set apagada_global = not p_activa, cambiado_en = now(), cambiado_por = auth.uid()
    where clave = p_funcion;
  else
    if not exists (select 1 from public.empresas where id = p_empresa) then
      raise exception 'Empresa inválida' using errcode = '22023';
    end if;
    select coalesce(fe.activa, f.por_defecto) into v_antes
    from public.funciones f left join public.funciones_empresa fe on fe.funcion = f.clave and fe.empresa_id = p_empresa
    where f.clave = p_funcion;
    insert into public.funciones_empresa (empresa_id, funcion, activa, cambiado_en, cambiado_por)
    values (p_empresa, p_funcion, p_activa, now(), auth.uid())
    on conflict (empresa_id, funcion) do update
      set activa = excluded.activa, cambiado_en = excluded.cambiado_en, cambiado_por = excluded.cambiado_por;
  end if;
  insert into public.auditoria (empresa_id, tabla, registro_id, accion, antes, despues)
  values (p_empresa, case when p_empresa is null then 'funciones' else 'funciones_empresa' end, p_empresa, 'UPDATE',
          jsonb_build_object('funcion', p_funcion, 'activa', v_antes),
          jsonb_build_object('funcion', p_funcion, 'activa', p_activa));
end;
$$;
revoke execute on function public.cambiar_funcion(uuid, text, boolean) from public, anon;
grant  execute on function public.cambiar_funcion(uuid, text, boolean) to authenticated;

-- Para el backoffice: catálogo, cada empresa con lo que tiene prendido y los últimos cambios.
create or replace function public.funciones_plataforma()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.soporte_con_llave() then
    return null;
  end if;
  return jsonb_build_object(
    'catalogo', (
      select jsonb_agg(jsonb_build_object('clave', f.clave, 'nombre', f.nombre, 'descripcion', f.descripcion,
               'por_defecto', f.por_defecto, 'depende_de', f.depende_de, 'apagada_global', f.apagada_global) order by f.orden)
      from public.funciones f),
    'empresas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', e.id, 'nombre', e.nombre, 'es_prueba', e.es_prueba,
               'activas', (select coalesce(jsonb_agg(f.clave order by f.orden), '[]'::jsonb) from public.funciones f
                           where public.funcion_activa_en(e.id, f.clave)),
               'elegidas', (select coalesce(jsonb_object_agg(fe.funcion, fe.activa), '{}'::jsonb)
                            from public.funciones_empresa fe where fe.empresa_id = e.id))
             order by e.es_prueba, e.nombre)
      from public.empresas e), '[]'::jsonb),
    'cambios', coalesce((
      select jsonb_agg(jsonb_build_object('en', a.en, 'empresa', (select nombre from public.empresas where id = a.empresa_id),
               'funcion', a.despues ->> 'funcion', 'activa', (a.despues ->> 'activa')::boolean) order by a.en desc, a.id desc)
      from (select * from public.auditoria where tabla in ('funciones', 'funciones_empresa') order by en desc, id desc limit 20) a
    ), '[]'::jsonb)
  );
end;
$$;
revoke execute on function public.funciones_plataforma() from public, anon;
grant  execute on function public.funciones_plataforma() to authenticated;

-- -----------------------------------------------------------------------------
-- 2. La base no deja guardar datos nuevos de una funcionalidad apagada
-- -----------------------------------------------------------------------------
create or replace function public.exigir_funcion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.funcion_activa_en(new.empresa_id, tg_argv[0]) then
    raise exception 'Esta función está apagada para la empresa' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function public.exigir_funcion() from public, anon, authenticated;

drop trigger if exists trg_funcion_gastos on public.gastos;
create trigger trg_funcion_gastos before insert on public.gastos
for each row execute function public.exigir_funcion('gastos');
drop trigger if exists trg_funcion_mantenimientos on public.mantenimientos;
create trigger trg_funcion_mantenimientos before insert on public.mantenimientos
for each row execute function public.exigir_funcion('mantenimiento');
drop trigger if exists trg_funcion_fotos on public.fotos_auto;
create trigger trg_funcion_fotos before insert on public.fotos_auto
for each row execute function public.exigir_funcion('fotos');
drop trigger if exists trg_funcion_constancias on public.constancias;
create trigger trg_funcion_constancias before insert on public.constancias
for each row execute function public.exigir_funcion('constancia');
drop trigger if exists trg_funcion_recordatorios on public.recordatorios;
create trigger trg_funcion_recordatorios before insert on public.recordatorios
for each row execute function public.exigir_funcion('recordatorios');

-- Con las fotos apagadas, la entrega no las pide aunque la empresa las tenga como obligatorias.
create or replace function public.exigir_fotos(p_empresa uuid, p_item uuid, p_momento text)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_faltan text[];
  v_auto text;
begin
  if not (select fotos_obligatorias from public.empresas where id = p_empresa)
     or not public.funcion_activa_en(p_empresa, 'fotos') then
    return;
  end if;
  v_faltan := public.fotos_que_faltan(p_item, p_momento);
  if cardinality(v_faltan) > 0 then
    select coalesce(nullif(trim(concat_ws(' ', ve.marca, ve.modelo)), ''), 'el auto') into v_auto
    from public.items_viaje i left join public.vehiculos ve on ve.id = i.vehiculo_id where i.id = p_item;
    raise exception 'Faltan fotos de % (%)', v_auto,
      (select string_agg(public.nombre_angulo(a), ', ') from unnest(v_faltan) a) using errcode = '22023';
  end if;
end;
$$;

-- El calendario de Google deja de andar si se apaga (el link vuelve a servir al prenderla).
create or replace function public.calendario_ics(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_empresa uuid;
begin
  select t.empresa_id into v_empresa
  from public.calendario_tokens t
  join public.perfiles p on p.user_id = t.user_id and p.empresa_id = t.empresa_id
  where t.token = p_token and t.revocado_en is null and p.activo and p.rol in ('dueno', 'administrativo');
  if v_empresa is null or not public.funcion_activa_en(v_empresa, 'calendario_google') then
    return null;
  end if;

  return jsonb_build_object(
    'empresa', (select nombre from public.empresas where id = v_empresa),
    'viajes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', v.id, 'numero', v.numero, 'fecha_salida', v.fecha_salida, 'fecha_llegada', v.fecha_llegada_estimada,
               'origen', v.origen, 'destino', v.destino, 'estado', v.estado,
               'unidad', (select nombre from public.unidades where id = v.unidad_id),
               'chofer', (select nombre from public.choferes where id = v.chofer_id),
               'autos', (select count(*) from public.items_viaje i where i.viaje_id = v.id and not i.cancelado))
             order by v.fecha_salida)
      from public.viajes v
      where v.empresa_id = v_empresa and v.estado <> 'cancelado'
        and coalesce(v.fecha_llegada_estimada, v.fecha_salida) >= public.hoy_ar() - 31
        and v.fecha_salida <= public.hoy_ar() + 183
    ), '[]'::jsonb),
    'bloqueos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', b.id, 'desde', b.desde, 'hasta', b.hasta, 'motivo', b.motivo,
               'quien', coalesce((select nombre from public.unidades where id = b.unidad_id), (select nombre from public.choferes where id = b.chofer_id)))
             order by b.desde)
      from public.bloqueos_disponibilidad b
      where b.empresa_id = v_empresa and b.anulado_en is null
        and b.hasta >= public.hoy_ar() - 31 and b.desde <= public.hoy_ar() + 183
    ), '[]'::jsonb)
  );
end;
$$;
revoke execute on function public.calendario_ics(text) from public;
grant  execute on function public.calendario_ics(text) to anon, authenticated;
