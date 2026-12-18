-- =============================================================================
-- TrakRoad · Medir la ayuda pública (/ayuda, sin login)
-- =============================================================================
-- Qué tema se abre, desde dónde se llegó y, si quiere, «¿te sirvió?». Es de la
-- plataforma, no de una empresa: sin empresa_id, sin usuario, sin texto libre, sin IP
-- (como admins_plataforma o chequeos_salud). Nadie lee ni escribe la tabla directo:
-- se escribe con registrar_ayuda y votar_ayuda (anon y authenticated) y solo soporte
-- ve el resumen (ayuda_plataforma).
-- Cualquiera con la clave pública puede llamar: topes GLOBALES de 120 por hora y 1000
-- por día (peor caso, unos 50 MB por año). Pasado el tope no se anota y devuelve null.
-- El id es un uuid aleatorio: es la clave para votar y solo la tiene quien abrió el tema.
-- Nada se borra. Se puede volver a correr sin error.
-- =============================================================================

create table if not exists public.consultas_ayuda (
  id     uuid primary key default gen_random_uuid(),
  tema   text not null check (tema ~ '^[a-z]{1,20}$'),
  desde  text not null check (desde in ('login', 'registro', 'desbloquear', 'recuperar', 'directo')),
  voto   text check (voto in ('si', 'no')),
  en     timestamptz not null default now()
);
create index if not exists consultas_ayuda_en on public.consultas_ayuda (en desc);

alter table public.consultas_ayuda enable row level security;
revoke all on public.consultas_ayuda from public, anon, authenticated;

-- Lista blanca de temas (la misma que lib/ayuda.ts). Para sumar uno: migración nueva.
create or replace function public.temas_ayuda()
returns text[]
language sql
immutable
set search_path = ''
as $$ select array['entrar', 'contrasena', 'faceid', 'bloqueo', 'alta', 'mail', 'chofer', 'instalar', 'empresa'] $$;
revoke execute on function public.temas_ayuda() from public, anon, authenticated;

-- Anota que se abrió un tema. Devuelve la clave para votar, o null si se pasó el tope.
create or replace function public.registrar_ayuda(p_tema text, p_desde text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hora int;
  v_dia  int;
  v_id   uuid;
begin
  if p_tema is null or not (p_tema = any (public.temas_ayuda()))
     or p_desde is null or p_desde not in ('login', 'registro', 'desbloquear', 'recuperar', 'directo') then
    raise exception 'Tema de ayuda inválido' using errcode = '22023';
  end if;
  -- Uno a la vez: así dos pedidos simultáneos no pasan el tope.
  perform pg_advisory_xact_lock(hashtext('consultas_ayuda'));
  select count(*) filter (where c.en > now() - interval '1 hour'), count(*)
  into v_hora, v_dia
  from public.consultas_ayuda c
  where c.en > now() - interval '1 day';
  if v_hora >= 120 or v_dia >= 1000 then
    return null;
  end if;
  insert into public.consultas_ayuda (tema, desde) values (p_tema, p_desde)
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.registrar_ayuda(text, text) from public;
grant  execute on function public.registrar_ayuda(text, text) to anon, authenticated;

-- «¿Te sirvió?»: con la clave que devolvió registrar_ayuda y dentro de los 30 minutos.
-- Se puede cambiar de opinión en ese plazo. Una clave que no existe no hace nada.
create or replace function public.votar_ayuda(p_id uuid, p_voto text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_voto is null or p_voto not in ('si', 'no') then
    raise exception 'Voto inválido' using errcode = '22023';
  end if;
  update public.consultas_ayuda
  set voto = p_voto
  where id = p_id and en > now() - interval '30 minutes';
end;
$$;
revoke execute on function public.votar_ayuda(uuid, text) from public;
grant  execute on function public.votar_ayuda(uuid, text) to anon, authenticated;

-- Resumen para soporte (/plataforma): últimos p_dias días. Sin claves (ids).
-- por_tema incluye los temas que nadie abrió (n = 0). max_por_hora: si se acerca a 120,
-- alguien está llenando el tope y los números de ese período no sirven.
create or replace function public.ayuda_plataforma(p_dias int default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_dias int := least(greatest(coalesce(p_dias, 30), 1), 365);
begin
  if not public.soy_admin_plataforma() then
    return null;
  end if;
  return (
    with c as materialized (
      select tema, desde, voto, en from public.consultas_ayuda
      where en > now() - make_interval(days => v_dias)
    ),
    temas as (
      select unnest(public.temas_ayuda()) as tema
      union
      select distinct tema from c
    )
    select jsonb_build_object(
      'dias', v_dias,
      'total', (select count(*) from c),
      'votos_si', (select count(*) from c where voto = 'si'),
      'votos_no', (select count(*) from c where voto = 'no'),
      'max_por_hora', coalesce((select max(n) from (select count(*) n from c group by date_trunc('hour', en)) h), 0),
      'por_tema', coalesce((
        select jsonb_agg(jsonb_build_object('tema', tema, 'n', n, 'si', si, 'no', no) order by n desc, tema)
        from (select t.tema, count(c.tema) n,
                     count(*) filter (where c.voto = 'si') si,
                     count(*) filter (where c.voto = 'no') no
              from temas t left join c on c.tema = t.tema
              group by t.tema) x), '[]'::jsonb),
      'por_desde', coalesce((
        select jsonb_object_agg(desde, n) from (select desde, count(*) n from c group by desde) x), '{}'::jsonb)
    )
  );
end;
$$;
revoke execute on function public.ayuda_plataforma(int) from public, anon;
grant  execute on function public.ayuda_plataforma(int) to authenticated;
