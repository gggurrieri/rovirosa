#!/usr/bin/env bash
# La migración 20270119 (código de viaje por empresa) renumera bien con varias empresas mezcladas:
# base con las migraciones ANTERIORES (numeración global, con un hueco por un rollback) → viajes de
# tres empresas intercalados → la migración y las siguientes → cada empresa 1..N en el orden de carga,
# numero_anterior con el número global y una fila de auditoría por viaje; las notificaciones sin
# mandar pasan al número nuevo (o vencen si no se pueden traducir) y las mandadas no se tocan.
# Usa las variables PG* estándar. Sale con error si algo no da.
set -euo pipefail
cd "$(dirname "$0")/../.."
BASE=${BASE_PRUEBAS:-rovirosa_pruebas}_renumerar
CORTE=20270119000000
ANTES=(); DESPUES=()
for m in supabase/migrations/*.sql; do
  if [[ "$(basename "$m")" < "$CORTE" ]]; then ANTES+=("$m"); else DESPUES+=("$m"); fi
done

psql -q -d postgres -c "drop database if exists $BASE with (force)" -c "create database $BASE" >/dev/null
psql -q -d "$BASE" -v ON_ERROR_STOP=1 -f test/stub_supabase.sql -f test/stub_storage.sql $(printf -- '-f %s ' "${ANTES[@]}") >/dev/null 2>&1
psql -q -d "$BASE" -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
insert into public.empresas (id, nombre) values
  ('00000000-0000-4000-8000-00000000000a', 'A'), ('00000000-0000-4000-8000-00000000000b', 'B'), ('00000000-0000-4000-8000-00000000000c', 'C');
-- Orden de carga global: A B A C (hueco) B A  →  números 1 2 3 4 (5 perdido) 6 7
create temp table orden (n int, empresa text);
insert into orden values (1, 'a'), (2, 'b'), (3, 'a'), (4, 'c');
insert into public.viajes (empresa_id, fecha_salida, origen, destino)
select ('00000000-0000-4000-8000-00000000000' || empresa)::uuid, '2026-12-01'::date - n, 'O' || n, 'D' || n from orden order by n;
begin;
insert into public.viajes (empresa_id, fecha_salida, origen, destino) values ('00000000-0000-4000-8000-00000000000a', '2026-12-01', 'X', 'X');
rollback;
-- B carga uno con fecha vieja (salida anterior a todos): el orden es el de carga, no el de la fecha
insert into public.viajes (empresa_id, fecha_salida, origen, destino) values ('00000000-0000-4000-8000-00000000000b', '2026-01-01', 'O6', 'D6');
insert into public.viajes (empresa_id, fecha_salida, origen, destino) values ('00000000-0000-4000-8000-00000000000a', '2026-12-05', 'O7', 'D7');
-- Notificaciones de A con los números globales: sin mandar (3 y 7), sin mandar con un número que
-- no es de A (2, de B) y una ya mandada (3). Más una entrega guardada en datos (viaje 7).
insert into auth.users (id, email) values ('aaaaaaaa-0000-4000-8000-00000000000a', 'a@a.com');
insert into public.notificaciones (empresa_id, user_id, tipo, clave, url, vence_en, enviado_en, datos) values
  ('00000000-0000-4000-8000-00000000000a', 'aaaaaaaa-0000-4000-8000-00000000000a', 'proximo_viaje', 'n1', '/viajes', now() + interval '1 day', null,
   '{"viajes": [{"numero": 3, "origen": "O3"}, {"numero": 7, "origen": "O7"}]}'),
  ('00000000-0000-4000-8000-00000000000a', 'aaaaaaaa-0000-4000-8000-00000000000a', 'viaje_agregado', 'n2', '/viajes', now() + interval '1 day', null,
   '{"viajes": [{"numero": 2, "origen": "O2"}]}'),
  ('00000000-0000-4000-8000-00000000000a', 'aaaaaaaa-0000-4000-8000-00000000000a', 'proximo_viaje', 'n3', '/viajes', now() + interval '1 day', now(),
   '{"viajes": [{"numero": 3}]}'),
  ('00000000-0000-4000-8000-00000000000a', 'aaaaaaaa-0000-4000-8000-00000000000a', 'auto_entregado', 'n4', '/viajes', now() + interval '1 day', null,
   '{"entregas": [{"viaje": 7, "autos": []}]}');
SQL
psql -q -d "$BASE" -v ON_ERROR_STOP=1 $(printf -- '-f %s ' "${DESPUES[@]}") >/dev/null 2>&1

fallas=0
esperar() {
  local obtenido; obtenido=$(psql -qtA -d "$BASE" -c "$2")
  if [ "$obtenido" = "$3" ]; then echo "   OK $1"; else echo "   FALLA $1: «$obtenido» (esperaba «$3»)"; fallas=$((fallas + 1)); fi
}
esperar "R1: cada empresa 1..N en el orden de carga, con el número global de antes" \
  "select string_agg(e.nombre || numero || '<' || numero_anterior, ' ' order by e.nombre, numero) from public.viajes v join public.empresas e on e.id = v.empresa_id" \
  "A1<1 A2<3 A3<7 B1<2 B2<6 C1<4"
esperar "R2: una fila de auditoría por viaje con el motivo" \
  "select count(*) from public.auditoria where tabla = 'viajes' and accion = 'UPDATE' and motivo = 'Numeración por empresa (V-0001)'" "6"
esperar "R2b: notificación sin mandar: el viaje #3 y el #7 pasan a 2 y 3, y sigue vigente" \
  "select string_agg(e ->> 'numero', ',') || '/' || (vence_en > now()) from public.notificaciones, jsonb_array_elements(datos -> 'viajes') e where clave = 'n1' group by vence_en" "2,3/true"
esperar "R2c: con un número que no es de la empresa no se traduce: queda igual y vence (no se borra)" \
  "select (datos -> 'viajes' -> 0 ->> 'numero') || '/' || (vence_en <= now()) from public.notificaciones where clave = 'n2'" "2/true"
esperar "R2d: la ya mandada no se toca" \
  "select (datos -> 'viajes' -> 0 ->> 'numero') || '/' || (vence_en > now()) from public.notificaciones where clave = 'n3'" "3/true"
esperar "R2e: una entrega guardada en datos (viaje #7) pasa a 3" \
  "select (datos -> 'entregas' -> 0 ->> 'viaje') || '/' || (vence_en > now()) from public.notificaciones where clave = 'n4'" "3/true"
esperar "R3: el siguiente viaje de A es el 4 y el de C el 2" \
  "insert into public.viajes (empresa_id, fecha_salida, origen, destino) values ('00000000-0000-4000-8000-00000000000a', '2026-12-09', 'N', 'N'), ('00000000-0000-4000-8000-00000000000c', '2026-12-09', 'N', 'N') returning numero" "$(printf '4\n2')"
esperar "R4: la columna ya no es una identidad (no queda secuencia para resincronizar)" \
  "select is_identity || '/' || is_nullable from information_schema.columns where table_schema = 'public' and table_name = 'viajes' and column_name = 'numero'" "NO/NO"
psql -q -d "$BASE" -v ON_ERROR_STOP=1 -f supabase/migrations/${CORTE}_codigo_viaje_por_empresa.sql >/dev/null 2>&1 \
  && esperar "R5: volver a correr la migración no renumera de nuevo" \
       "select string_agg(e.nombre || numero, ' ' order by e.nombre, numero) from public.viajes v join public.empresas e on e.id = v.empresa_id" "A1 A2 A3 A4 B1 B2 C1 C2" \
  || { echo "   FALLA R5: la migración no se puede volver a correr"; fallas=$((fallas + 1)); }

psql -q -d postgres -c "drop database if exists $BASE with (force)" >/dev/null
[ "$fallas" -eq 0 ] || exit 1
