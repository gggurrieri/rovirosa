-- Toda función de public fija su search_path (asesor de seguridad de Supabase, 20270115).
-- Sin eso, una función toma los esquemas de quien la llama y podría usar un objeto plantado
-- con el mismo nombre en otro esquema. Las de extensiones no cuentan.
-- Base con: stub_supabase.sql → stub_storage.sql → migraciones → seed.sql → reloj fijo.
\set ON_ERROR_STOP 1

do $$
declare v text;
begin
  select string_agg(p.oid::regprocedure::text, ', ' order by p.proname) into v
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prokind = 'f'
    and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')
    and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e');
  if v is not null then
    raise exception 'FALLA 1: funciones sin search_path fijo (agregá set search_path = public): %', v;
  end if;
  raise notice 'OK 1: todas las funciones de public fijan su search_path';
end $$;

-- Siguen andando las que usan funciones de Postgres o triggers (muestra)
do $$ begin
  if length(public.token_nuevo()) <> 64 then raise exception 'FALLA 2: token_nuevo'; end if;
  if public.normalizar_texto('  José  C. PAZ ') is null then raise exception 'FALLA 2: normalizar_texto'; end if;
  if public.plata_ar(125000000, 'ARS') not like '%1.250.000%' then raise exception 'FALLA 2: plata_ar %', public.plata_ar(125000000, 'ARS'); end if;
  raise notice 'OK 2: token_nuevo, normalizar_texto y plata_ar siguen andando';
end $$;

-- Las funciones del seguimiento (20270121, search_path vacío y nombres calificados) andan
do $$ begin
  if public.seguimiento_publico(repeat('a', 64)) is not null or public.seguimiento_publico('x') is not null then
    raise exception 'FALLA 3: seguimiento_publico';
  end if;
  if exists (select 1 from pg_proc p where p.oid in ('public.seguimiento_publico(text)'::regprocedure, 'public.link_seguimiento(uuid, boolean)'::regprocedure,
               'public.anular_link_seguimiento(uuid)'::regprocedure, 'public.estado_seguimiento(uuid)'::regprocedure,
               'public.blindar_seguimiento_link()'::regprocedure, 'public.auditar_seguimiento_link()'::regprocedure,
               'public.guardar_empresa(text, text, int, text)'::regprocedure)
             and not ('search_path=""' = any (p.proconfig))) then
    raise exception 'FALLA 3: alguna función del seguimiento no tiene search_path vacío';
  end if;
  raise notice 'OK 3: las funciones del seguimiento y guardar_empresa fijan search_path vacío y andan';
end $$;
