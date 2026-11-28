-- =============================================================================
-- TrakRoad · Bloqueo por inactividad (Face ID)
--   Cada empresa decide, por rol, cuántos minutos sin usar la app pasan antes de
--   volver a pedir Face ID (o la contraseña). 0 = no se bloquea.
--   Por defecto: 5 minutos el dueño (celular) y 30 el administrativo (computadora).
--   Las llaves de acceso (passkeys) las guarda Supabase Auth: acá no hay datos biométricos.
-- Se puede volver a correr sin error.
-- =============================================================================

alter table public.empresas add column if not exists bloqueo_minutos_dueno int not null default 5;
alter table public.empresas add column if not exists bloqueo_minutos_administrativo int not null default 30;
alter table public.empresas drop constraint if exists empresas_bloqueo_minutos;
alter table public.empresas add constraint empresas_bloqueo_minutos
  check (bloqueo_minutos_dueno between 0 and 240 and bloqueo_minutos_administrativo between 0 and 240);

-- La app lee los dos valores de su empresa y aplica el de su rol (lib/bloqueo.ts).
create or replace function public.guardar_bloqueo(p_dueno int, p_administrativo int)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if coalesce(public.mi_rol(), '') <> 'dueno' then
    raise exception 'Solo el dueño puede cambiar el bloqueo' using errcode = '42501';
  end if;
  if p_dueno is null or p_administrativo is null
     or p_dueno not between 0 and 240 or p_administrativo not between 0 and 240 then
    raise exception 'Los minutos de bloqueo van de 0 (nunca) a 240' using errcode = '22023';
  end if;
  update public.empresas
  set bloqueo_minutos_dueno = p_dueno, bloqueo_minutos_administrativo = p_administrativo
  where id = public.mi_empresa();
end;
$$;

revoke execute on function public.guardar_bloqueo(int, int) from public, anon;
grant  execute on function public.guardar_bloqueo(int, int) to authenticated;
