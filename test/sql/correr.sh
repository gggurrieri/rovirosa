#!/usr/bin/env bash
# Corre cada archivo de pruebas SQL sobre una base nueva con las migraciones y el seed.
# Usa las variables de conexión estándar de Postgres (PGHOST, PGPORT, PGUSER, PGPASSWORD).
# Sale con error si alguna prueba dice FALLA o si algo da error.
set -euo pipefail
cd "$(dirname "$0")/../.."

BASE=${BASE_PRUEBAS:-rovirosa_pruebas}
PRUEBAS=(test/pruebas_fase1.sql test/pruebas_cobros.sql test/pruebas_viajes.sql test/pruebas_resultados_comprobantes.sql test/pruebas_grilla.sql test/pruebas_editar_usuarios.sql test/pruebas_entrega_cancelacion.sql test/pruebas_metricas.sql test/pruebas_demo.sql test/pruebas_clientes.sql test/pruebas_configuracion.sql test/pruebas_arranque.sql test/pruebas_calendario.sql test/pruebas_calendario_google.sql test/pruebas_entrega_por_auto.sql test/pruebas_accesos.sql test/pruebas_cobranza.sql test/pruebas_bloqueo.sql test/pruebas_constancias.sql test/pruebas_exportacion.sql test/pruebas_fecha_pedida.sql test/pruebas_gastos.sql test/pruebas_combustible.sql test/pruebas_mantenimiento.sql test/pruebas_fotos.sql test/pruebas_ganancia.sql test/pruebas_recibos.sql test/pruebas_costos_fijos.sql test/pruebas_adopcion_plataforma.sql test/pruebas_salud.sql test/pruebas_empresas_prueba.sql test/pruebas_consultas_asistente.sql test/pruebas_asistente_beta.sql test/pruebas_asistente_ia.sql test/pruebas_funciones.sql test/pruebas_avisos.sql test/pruebas_alertas.sql test/pruebas_motivo_cancelacion.sql test/pruebas_notificaciones.sql test/pruebas_mas_notificaciones.sql test/pruebas_primeros_pasos.sql test/pruebas_novedades.sql test/pruebas_fechas_entrega.sql test/pruebas_ayuda.sql test/pruebas_alerta_mails.sql test/pruebas_admin_ve_ganancia.sql test/pruebas_search_path.sql test/pruebas_buscar_autos.sql test/pruebas_identificacion_obligatoria.sql test/pruebas_codigo_viaje.sql test/pruebas_constancia_envios.sql test/pruebas_seguimiento.sql test/pruebas_salidas.sql test/pruebas_propuestas_ia.sql)
# MIGRACIONES_DIR permite probar contra otra carpeta (por ejemplo, una versión rota a propósito).
MIGRACIONES=("${MIGRACIONES_DIR:-supabase/migrations}"/*.sql)

crear_base() {
  psql -q -d postgres -c "drop database if exists $BASE" -c "create database $BASE" >/dev/null 2>&1
  # Orden de producción: primera migración, seed, el resto de las migraciones.
  # Al final, el reloj fijo (test/reloj_fijo.sql): las pruebas no dependen del día en que corren.
  psql -q -d "$BASE" -v ON_ERROR_STOP=1 \
    -f test/stub_supabase.sql -f test/stub_storage.sql \
    -f "${MIGRACIONES[0]}" -f supabase/seed.sql \
    $(printf -- '-f %s ' "${MIGRACIONES[@]:1}") -f test/reloj_fijo.sql >/dev/null 2>&1
}

fallas=0
for prueba in "${PRUEBAS[@]}"; do
  echo "▶ $prueba"
  crear_base
  salida=$(psql -q -d "$BASE" -f "$prueba" 2>&1 || true)
  echo "$salida" | grep -oE "(OK [0-9]+.*|FALLA.*|ERROR.*)" | sed 's/^/   /'
  if echo "$salida" | grep -qE "FALLA|ERROR"; then fallas=$((fallas + 1)); fi
done

psql -q -d postgres -c "drop database if exists $BASE" >/dev/null 2>&1

# Pruebas que necesitan más de una sesión o una base a mitad de las migraciones
for script in test/sql/renumerar_viajes.sh test/sql/concurrencia_numero.sh test/sql/concurrencia_envio_constancia.sh test/sql/concurrencia_seguimiento.sh test/sql/concurrencia_salidas.sh test/sql/concurrencia_consultas_ia.sh; do
  echo "▶ $script"
  estado=0
  salida=$(BASE_PRUEBAS=$BASE bash "$script" 2>&1) || estado=$?
  echo "$salida" | grep -oE "(OK .*|FALLA.*|ERROR.*)" | sed 's/^/   /' || true
  if [ "$estado" -ne 0 ] || echo "$salida" | grep -qE "FALLA|ERROR"; then fallas=$((fallas + 1)); fi
done

if [ "$fallas" -gt 0 ]; then echo "❌ $fallas archivo(s) con fallas"; exit 1; fi
echo "✅ Todas las pruebas SQL pasaron"
