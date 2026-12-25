-- El asistente con IA solo se puede prender en una empresa que ya tiene prendido el «Asistente beta».
-- Sin el beta nadie ve el 💬 y la reserva ya se negaba (reservar_consulta_ia), pero el backoffice
-- dejaba guardar «Con IA» y quedaba un estado confuso. Apagarla o cambiar el tope de una empresa que
-- ya está con IA se sigue pudiendo aunque el beta esté apagado.
create or replace function public.cambiar_asistente_empresa(p_empresa uuid, p_modo text, p_tope int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_antes jsonb;
begin
  -- 42501 sin Face ID; 28000 si el Face ID tiene más de 15 minutos (la app ofrece identificarse otra vez).
  perform public.exigir_soporte_para_cambiar();
  if p_modo is null or p_modo not in ('beta', 'ia') or p_tope is null or p_tope not between 0 and 1000
     or not exists (select 1 from public.empresas where id = p_empresa) then
    raise exception 'Modo o tope del asistente inválido' using errcode = '22023';
  end if;
  select jsonb_build_object('modo', coalesce(a.modo, 'beta'), 'tope_diario', coalesce(a.tope_diario, 50)) into v_antes
  from (select 1) x left join public.asistente_empresa a on a.empresa_id = p_empresa;
  if p_modo = 'ia' and v_antes ->> 'modo' <> 'ia' and not public.funcion_activa_en(p_empresa, 'asistente_beta') then
    raise exception 'Primero prendé el «Asistente beta» de esta empresa' using errcode = '22023';
  end if;
  insert into public.asistente_empresa (empresa_id, modo, tope_diario, cambiado_en, cambiado_por)
  values (p_empresa, p_modo, p_tope, now(), auth.uid())
  on conflict (empresa_id) do update
    set modo = excluded.modo, tope_diario = excluded.tope_diario, cambiado_en = excluded.cambiado_en, cambiado_por = excluded.cambiado_por;
  insert into public.auditoria (empresa_id, tabla, registro_id, accion, antes, despues)
  values (p_empresa, 'asistente_empresa', p_empresa, 'UPDATE', v_antes, jsonb_build_object('modo', p_modo, 'tope_diario', p_tope));
end;
$$;
revoke execute on function public.cambiar_asistente_empresa(uuid, text, int) from public, anon;
grant  execute on function public.cambiar_asistente_empresa(uuid, text, int) to authenticated;
