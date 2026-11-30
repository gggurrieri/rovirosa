-- =============================================================================
-- La firma de una constancia no se lee por la API
-- =============================================================================
-- Hasta ahora un usuario (dueño o administrativo) podía pedir la columna "firma" de todas las
-- constancias directo por la API, aunque la app nunca la muestra: el PDF la lee adentro de
-- constancia_publica() (security definer). Se quita el permiso de leer esa columna y se deja el
-- resto. El link de la constancia (token) sigue visible: es el que la app manda al cliente.
revoke select on public.constancias from authenticated;
grant select (
  id, empresa_id, numero, viaje_id, cliente_id, receptor_nombre, receptor_dni, observaciones,
  fecha, entregado_en, link_id, registrado_por, token, token_vence, token_anulado_en,
  anulada_en, anulada_motivo, anulada_por
) on public.constancias to authenticated;
