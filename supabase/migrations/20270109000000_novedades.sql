-- Marca ✨ «Nuevo» en el menú: una función prendida (o lanzada) hace menos de 14 días se marca
-- hasta que cada usuario entra a su sección.
--
-- ¿Desde cuándo es nueva para una empresa? La fecha más reciente entre:
--   · cuándo se prendió para esa empresa desde el backoffice (funciones_empresa.cambiado_en, activa), y
--   · cuándo se lanzó para todos (funciones.lanzada_en). Al sumar una función al catálogo prendida
--     por defecto, la migración que la inserta tiene que poner lanzada_en = now().
-- Si la empresa se creó después, no es nueva para ella (la conoció así desde el primer día).

alter table public.funciones add column if not exists lanzada_en timestamptz;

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

-- Desde cuándo una función es nueva para una empresa (null: no lo es). Interna.
create or replace function public.novedad_desde(p_empresa uuid, p_funcion text)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select case when d.desde > now() - interval '14 days' and d.desde > e.creado_en then d.desde end
  from public.empresas e
  cross join lateral (
    select greatest(
      (select f.lanzada_en from public.funciones f where f.clave = p_funcion),
      (select fe.cambiado_en from public.funciones_empresa fe
       where fe.empresa_id = p_empresa and fe.funcion = p_funcion and fe.activa)
    ) as desde
  ) d
  where e.id = p_empresa
$$;
revoke execute on function public.novedad_desde(uuid, text) from public, anon, authenticated;

-- Las funciones nuevas que quien pide todavía no vio (prendidas para su empresa).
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
  select p.empresa_id into v_empresa from public.perfiles p where p.user_id = v_uid and p.activo;
  if v_empresa is null then
    return '{}';
  end if;
  return coalesce((
    select array_agg(f.clave order by f.orden)
    from public.funciones f
    cross join lateral (select public.novedad_desde(v_empresa, f.clave) as desde) n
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
create or replace function public.marcar_novedad_vista(p_funcion text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := auth.uid();
  v_empresa uuid;
  v_desde   timestamptz;
begin
  select p.empresa_id into v_empresa from public.perfiles p where p.user_id = v_uid and p.activo;
  if v_empresa is null then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  v_desde := public.novedad_desde(v_empresa, p_funcion);
  if v_desde is null then
    return;
  end if;
  insert into public.novedades_vistas (user_id, empresa_id, funcion)
  select v_uid, v_empresa, p_funcion
  where not exists (
    select 1 from public.novedades_vistas v
    where v.user_id = v_uid and v.empresa_id = v_empresa and v.funcion = p_funcion and v.visto_en >= v_desde);
end;
$$;
revoke all on function public.marcar_novedad_vista(text) from public, anon;
grant execute on function public.marcar_novedad_vista(text) to authenticated;
