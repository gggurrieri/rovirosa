-- =============================================================================
-- Primeros pasos: la tarjeta «Empezá a usar TrakRoad» del Inicio
-- =============================================================================
-- Cada persona ve sus pasos según el rol, y cada paso se tilda solo cuando pasa de verdad (lo
-- dicen los datos que la base ya guarda; un paso hecho antes de que existiera la tarjeta
-- cuenta). No guarda pasos: los calcula cada vez. Lo único nuevo que se guarda es quién la
-- ocultó (nada se borra: ocultar es una fila, no se vuelve atrás).
--
--   Dueño:          Face ID · avisos · empezar o terminar un viaje · recordar un cobro
--   Administrativo: primer viaje · link del chofer · primer cobro · recibo · revisar un gasto
--   Dueño sin administrativo activo (carga todo él): Face ID · avisos · primer viaje ·
--                   link del chofer · primer cobro · recordar un cobro
--
-- Un paso de una funcionalidad apagada para la empresa no aparece. Se prende o se apaga por
-- empresa desde el backoffice (funcionalidad «primeros_pasos»).

insert into public.funciones (clave, nombre, descripcion, por_defecto, depende_de, orden) values
  ('primeros_pasos', 'Primeros pasos', 'Tarjeta «Empezá a usar TrakRoad» en el Inicio, con los pasos de cada rol.', true, null, 12)
on conflict (clave) do nothing;

-- Quién ocultó la tarjeta (o la cerró al completarla)
create table if not exists public.primeros_pasos_ocultos (
  user_id     uuid primary key references auth.users (id),
  empresa_id  uuid not null references public.empresas (id),
  oculto_en   timestamptz not null default now()
);
alter table public.primeros_pasos_ocultos enable row level security;
revoke all on public.primeros_pasos_ocultos from public, anon, authenticated;
-- Cada uno ve solo su fila; se escribe solo con ocultar_primeros_pasos().
grant select on public.primeros_pasos_ocultos to authenticated;
drop policy if exists primeros_pasos_ocultos_ver on public.primeros_pasos_ocultos;
create policy primeros_pasos_ocultos_ver on public.primeros_pasos_ocultos
  for select to authenticated
  using (user_id = auth.uid() and empresa_id = public.mi_empresa());

-- Para «empezó o terminó un viaje» de quien pide, sin recorrer toda la auditoría
create index if not exists auditoria_viajes_usuario on public.auditoria (usuario, empresa_id) where tabla = 'viajes';

-- Los pasos de quien pide: {"rol", "oculto", "pasos": [{"clave", "hecho"}]}. Sin perfil activo,
-- chofer o funcionalidad apagada: null (no hay tarjeta).
create or replace function public.mis_primeros_pasos()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := auth.uid();
  v_empresa  uuid;
  v_rol      text;
  v_solo     boolean;
  v_claves   text[];
  v_pasos    jsonb := '[]'::jsonb;
  v_clave    text;
  v_hecho    boolean;
begin
  select p.empresa_id, p.rol into v_empresa, v_rol
  from public.perfiles p where p.user_id = v_uid and p.activo;
  if v_empresa is null or v_rol not in ('dueno', 'administrativo')
     or not public.funcion_activa_en(v_empresa, 'primeros_pasos') then
    return null;
  end if;

  if v_rol = 'dueno' then
    -- ¿Carga todo él? (ningún administrativo activo en la empresa)
    v_solo := not exists (
      select 1 from public.perfiles a where a.empresa_id = v_empresa and a.rol = 'administrativo' and a.activo
    );
    v_claves := case when v_solo
      then array['llave', 'avisos', 'viaje', 'link_chofer', 'cobro', 'recordatorio']
      else array['llave', 'avisos', 'mover_viaje', 'recordatorio'] end;
  else
    v_claves := array['viaje', 'link_chofer', 'cobro', 'recibo', 'gasto'];
  end if;

  foreach v_clave in array v_claves loop
    -- Pasos de una funcionalidad apagada: no aparecen
    continue when v_clave = 'avisos' and not public.funcion_activa_en(v_empresa, 'notificaciones');
    continue when v_clave = 'recordatorio' and not public.funcion_activa_en(v_empresa, 'recordatorios');
    continue when v_clave = 'link_chofer' and not public.funcion_activa_en(v_empresa, 'constancia');
    continue when v_clave = 'gasto' and not public.funcion_activa_en(v_empresa, 'gastos');

    v_hecho := case v_clave
      when 'llave' then exists (select 1 from auth.webauthn_credentials w where w.user_id = v_uid)
      when 'avisos' then exists (
        select 1 from public.suscripciones_push s where s.user_id = v_uid and s.empresa_id = v_empresa and s.baja_en is null)
      -- Marcó la salida o la llegada de un viaje (cancelar o reprogramar no cuentan)
      when 'mover_viaje' then exists (
        select 1 from public.auditoria a
        where a.tabla = 'viajes' and a.usuario = v_uid and a.empresa_id = v_empresa and a.accion = 'UPDATE'
          and (a.antes ->> 'estado') is distinct from (a.despues ->> 'estado')
          and (a.despues ->> 'estado') in ('en_viaje', 'entregado'))
      when 'recordatorio' then exists (
        select 1 from public.recordatorios r where r.empresa_id = v_empresa and r.enviado_por = v_uid and r.canal = 'whatsapp')
      -- Los de la oficina cuentan para la empresa: el primer viaje es uno solo, lo cargue quien lo cargue
      when 'viaje' then exists (select 1 from public.viajes v where v.empresa_id = v_empresa)
      when 'link_chofer' then exists (select 1 from public.links_entrega l where l.empresa_id = v_empresa)
      when 'cobro' then exists (select 1 from public.pagos p where p.empresa_id = v_empresa and p.anulado_en is null)
      -- Se mide que el recibo exista (no si se mandó), por eso el paso dice «Hacé»; un pago anulado no cuenta
      when 'recibo' then exists (
        select 1 from public.recibos r join public.pagos p on p.id = r.pago_id
        where r.empresa_id = v_empresa and p.anulado_en is null)
      when 'gasto' then exists (select 1 from public.gastos g where g.empresa_id = v_empresa and g.revisado_en is not null)
      else false
    end;
    v_pasos := v_pasos || jsonb_build_object('clave', v_clave, 'hecho', v_hecho);
  end loop;

  return jsonb_build_object(
    'rol', v_rol,
    'oculto', exists (select 1 from public.primeros_pasos_ocultos o where o.user_id = v_uid and o.empresa_id = v_empresa),
    'pasos', v_pasos
  );
end;
$$;
revoke all on function public.mis_primeros_pasos() from public, anon;
grant execute on function public.mis_primeros_pasos() to authenticated;

-- Ocultar la tarjeta (o cerrarla al completarla). Repetir no hace nada.
create or replace function public.ocultar_primeros_pasos()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_empresa uuid;
begin
  select p.empresa_id into v_empresa
  from public.perfiles p where p.user_id = auth.uid() and p.activo and p.rol in ('dueno', 'administrativo');
  if v_empresa is null or not public.funcion_activa_en(v_empresa, 'primeros_pasos') then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  insert into public.primeros_pasos_ocultos (user_id, empresa_id) values (auth.uid(), v_empresa)
  on conflict (user_id) do nothing;
  -- Nada cambia sin quedar en auditoría (la tabla no tiene «id», por eso va acá y no con el trigger común).
  if found then
    insert into public.auditoria (empresa_id, tabla, registro_id, accion, despues)
    values (v_empresa, 'primeros_pasos_ocultos', auth.uid(), 'INSERT', jsonb_build_object('oculto', true));
  end if;
end;
$$;
revoke all on function public.ocultar_primeros_pasos() from public, anon;
grant execute on function public.ocultar_primeros_pasos() to authenticated;
