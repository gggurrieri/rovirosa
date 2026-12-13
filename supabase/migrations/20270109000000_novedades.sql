-- Marca ✨ «Nuevo» en el menú: una función prendida (o lanzada) hace menos de 14 días se marca
-- hasta que cada usuario entra a su sección.
--
-- ¿Desde cuándo es nueva para una empresa? La fecha más reciente entre:
--   · cuándo se prendió de verdad para esa empresa desde el backoffice (funciones_empresa.prendida_en:
--     pasó de apagada a prendida; volver a guardar lo que ya estaba prendido no cuenta), y
--   · cuándo se lanzó para todos (funciones.lanzada_en). Al sumar una función al catálogo prendida
--     por defecto, la migración que la inserta tiene que poner lanzada_en = now().
-- No es nueva si la empresa tiene menos de un día (lo que soporte ajusta durante el alta) ni para
-- quien entró a la empresa después (la conoció así desde el primer día).

alter table public.funciones add column if not exists lanzada_en timestamptz;
alter table public.funciones_empresa add column if not exists prendida_en timestamptz;

-- prendida_en: solo cuando cambia de apagada a prendida (lo mantiene la base, no el backoffice).
create or replace function public.marcar_prendida_en()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_antes boolean;
begin
  if tg_op = 'INSERT' then
    select f.por_defecto into v_antes from public.funciones f where f.clave = new.funcion;
  else
    v_antes := old.activa;
    new.prendida_en := old.prendida_en;
  end if;
  if new.activa and not coalesce(v_antes, false) then
    new.prendida_en := now();
  elsif not new.activa then
    new.prendida_en := null;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_prendida_en on public.funciones_empresa;
create trigger trg_prendida_en before insert or update on public.funciones_empresa
  for each row execute function public.marcar_prendida_en();

-- Quién vio qué novedad. Solo se agrega (nada se edita ni se borra): cada fila ya es el registro.
create table if not exists public.novedades_vistas (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users (id),
  empresa_id  uuid not null references public.empresas (id),
  funcion     text not null references public.funciones (clave),
  visto_en    timestamptz not null default now()
);
create index if not exists novedades_vistas_usuario on public.novedades_vistas (user_id, funcion, visto_en desc);
alter table public.novedades_vistas enable row level security;
revoke all on public.novedades_vistas from public, anon, authenticated;
grant select on public.novedades_vistas to authenticated;
drop policy if exists novedades_vistas_ver on public.novedades_vistas;
create policy novedades_vistas_ver on public.novedades_vistas
  for select to authenticated
  using (user_id = auth.uid() and empresa_id = public.mi_empresa());

-- Desde cuándo una función es nueva para un usuario de una empresa (null: no lo es). Interna.
create or replace function public.novedad_desde(p_empresa uuid, p_user uuid, p_funcion text)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when d.desde > now() - interval '14 days'
     and d.desde > e.creado_en + interval '1 day'
     and d.desde > p.creado_en
    then d.desde end
  from public.empresas e
  join public.perfiles p on p.user_id = p_user and p.empresa_id = e.id
  cross join lateral (
    select greatest(
      (select f.lanzada_en from public.funciones f where f.clave = p_funcion),
      (select fe.prendida_en from public.funciones_empresa fe
       where fe.empresa_id = p_empresa and fe.funcion = p_funcion and fe.activa)
    ) as desde
  ) d
  where e.id = p_empresa
$$;
revoke execute on function public.novedad_desde(uuid, uuid, text) from public, anon, authenticated;

-- Las funciones nuevas que quien pide todavía no vio (prendidas para su empresa). Solo para quienes
-- gestionan: el chofer no tiene esas secciones.
create or replace function public.mis_novedades()
returns text[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := auth.uid();
  v_empresa uuid;
begin
  select p.empresa_id into v_empresa
  from public.perfiles p where p.user_id = v_uid and p.activo and p.rol in ('dueno', 'administrativo');
  if v_empresa is null then
    return '{}';
  end if;
  return coalesce((
    select array_agg(f.clave order by f.orden)
    from public.funciones f
    cross join lateral (select public.novedad_desde(v_empresa, v_uid, f.clave) as desde) n
    where n.desde is not null
      and public.funcion_activa_en(v_empresa, f.clave)
      and not exists (
        select 1 from public.novedades_vistas v
        where v.user_id = v_uid and v.empresa_id = v_empresa and v.funcion = f.clave and v.visto_en >= n.desde)
  ), '{}');
end;
$$;
revoke all on function public.mis_novedades() from public, anon;
grant execute on function public.mis_novedades() to authenticated;

-- Entró a la sección: la marca se va. Solo si de verdad era nueva y no la vio (una fila por novedad).
-- Devuelve si guardó algo (la app solo recarga «Más» en ese caso).
create or replace function public.marcar_novedad_vista(p_funcion text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := auth.uid();
  v_empresa uuid;
  v_desde   timestamptz;
begin
  select p.empresa_id into v_empresa
  from public.perfiles p where p.user_id = v_uid and p.activo and p.rol in ('dueno', 'administrativo');
  if v_empresa is null then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  v_desde := public.novedad_desde(v_empresa, v_uid, p_funcion);
  if v_desde is null then
    return false;
  end if;
  -- Dos pestañas a la vez no dejan dos filas
  perform pg_advisory_xact_lock(hashtext(v_uid::text || ':' || p_funcion));
  insert into public.novedades_vistas (user_id, empresa_id, funcion)
  select v_uid, v_empresa, p_funcion
  where not exists (
    select 1 from public.novedades_vistas v
    where v.user_id = v_uid and v.empresa_id = v_empresa and v.funcion = p_funcion and v.visto_en >= v_desde);
  return found;
end;
$$;
revoke all on function public.marcar_novedad_vista(text) from public, anon;
grant execute on function public.marcar_novedad_vista(text) to authenticated;
