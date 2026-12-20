-- =============================================================================
-- search_path fijo en las funciones que no lo tenían
-- =============================================================================
-- El asesor de seguridad de Supabase marcó 28 funciones con "search_path mutable": toman la
-- lista de esquemas de quien las llama, así que en teoría alguien podría crear un objeto con
-- el mismo nombre en otro esquema y que la función use ese en lugar del de public.
--
-- Ninguna es security definer (son triggers de blindaje y validación, y funciones de texto),
-- así que el riesgo era bajo. Igual se fija en public, como el resto de las funciones.
-- pg_catalog siempre se busca primero: gen_random_uuid() y las funciones de Postgres siguen andando.
--
-- La prueba test/pruebas_search_path.sql falla si una función nueva de public no lo fija.
-- =============================================================================

alter function public.blindar_bloqueo() set search_path = public;
alter function public.blindar_consumo() set search_path = public;
alter function public.blindar_item() set search_path = public;
alter function public.blindar_recordatorio() set search_path = public;
alter function public.blindar_unidad() set search_path = public;
alter function public.blindar_vehiculo() set search_path = public;
alter function public.blindar_viaje() set search_path = public;
alter function public.campos_editables_viaje(text) set search_path = public;
alter function public.cobrado_item(uuid) set search_path = public;
alter function public.firma_valida(text) set search_path = public;
alter function public.foto_ticket_valida(text) set search_path = public;
alter function public.hoy_ar() set search_path = public;
alter function public.mensaje_edicion_viaje(text) set search_path = public;
alter function public.nombre_angulo(text) set search_path = public;
alter function public.normalizar_texto(text) set search_path = public;
alter function public.plata_ar(bigint, text) set search_path = public;
alter function public.proteger_aplicacion() set search_path = public;
alter function public.proteger_bloqueo() set search_path = public;
alter function public.proteger_cancelacion() set search_path = public;
alter function public.proteger_item() set search_path = public;
alter function public.proteger_pago() set search_path = public;
alter function public.proteger_perfil() set search_path = public;
alter function public.texto_entrega(text) set search_path = public;
alter function public.token_nuevo() set search_path = public;
alter function public.ubicacion_valida(numeric, numeric, integer) set search_path = public;
alter function public.validar_aplicacion() set search_path = public;
alter function public.validar_cliente_pago() set search_path = public;
alter function public.verificar_misma_empresa(regclass, uuid, uuid, text) set search_path = public;
