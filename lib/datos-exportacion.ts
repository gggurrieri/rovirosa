// Lectura de todos los datos de la empresa para exportarlos.
// Con la sesión del usuario (nunca la clave de servicio): RLS deja ver solo su empresa.
// Supabase corta cada consulta en 1000 filas sin avisar: se lee por páginas y se compara
// con el conteo, para no entregar nunca un archivo incompleto.

import type { DatosExportacion, Fila } from "./exportacion";
import { crearClienteServidor } from "./supabase/server";

const POR_PAGINA = 1000;

// Se ordena por claves que nunca cambian (id): editar un nombre o una fecha durante la exportación
// no mueve filas entre páginas.
type Fuente = { tabla: string; columnas: string; orden: string[] };

const FUENTES: Record<keyof DatosExportacion, Fuente> = {
  empresa: { tabla: "empresas", columnas: "*", orden: ["id"] },
  viajes: { tabla: "viajes", columnas: "*", orden: ["numero"] },
  items: { tabla: "items_viaje", columnas: "*", orden: ["id"] },
  saldos: { tabla: "v_items_saldo", columnas: "id,viaje_numero,fecha_salida,origen,destino,vehiculo,cobrado_centavos,saldo_centavos,estado_cobro,vencido", orden: ["id"] },
  clientes: { tabla: "clientes", columnas: "*", orden: ["id"] },
  vehiculos: { tabla: "vehiculos", columnas: "*", orden: ["id"] },
  pagos: { tabla: "pagos", columnas: "*", orden: ["id"] },
  aplicaciones: { tabla: "aplicaciones_pago", columnas: "*", orden: ["id"] },
  recordatorios: { tabla: "recordatorios", columnas: "*", orden: ["id"] },
  // Vista sin firma ni link (solo el dueño la ve).
  constancias: { tabla: "v_export_constancias", columnas: "*", orden: ["numero"] },
  constanciaItems: { tabla: "constancia_items", columnas: "constancia_id,item_id,anulado", orden: ["constancia_id", "item_id"] },
  choferes: { tabla: "choferes", columnas: "id,nombre,telefono,activo,creado_en", orden: ["id"] },
  unidades: { tabla: "unidades", columnas: "*", orden: ["id"] },
  tarifas: { tabla: "tarifas", columnas: "*", orden: ["id"] },
  tarifasConsumo: { tabla: "tarifas_consumo", columnas: "tarifa_id,unidad_id,litros_esperados", orden: ["tarifa_id", "unidad_id"] },
  bloqueos: { tabla: "bloqueos_disponibilidad", columnas: "*", orden: ["id"] },
  // Sin la foto del ticket (pesa; queda en la app)
  gastos: { tabla: "gastos", columnas: "*", orden: ["id"] },
  controles: { tabla: "controles_mantenimiento", columnas: "*", orden: ["id"] },
  // Sin la foto de la factura (queda en la app)
  mantenimientos: { tabla: "mantenimientos", columnas: "*", orden: ["id"] },
  cotizaciones: { tabla: "cotizaciones", columnas: "moneda,valor,actualizado_en", orden: ["moneda"] },
  // Sin email (minimización): el nombre alcanza para saber quién hizo qué.
  usuarios: { tabla: "perfiles", columnas: "user_id,nombre,rol,activo,creado_en", orden: ["user_id"] },
  // Vista sin tokens ni firmas (solo el dueño la ve).
  auditoria: { tabla: "v_export_auditoria", columnas: "*", orden: ["id"] },
};

type Cliente = Awaited<ReturnType<typeof crearClienteServidor>>;

/** Lee una tabla completa, de a páginas. Si faltan filas, falla (mejor que un archivo incompleto). */
export async function leerCompleto(supabase: Cliente, f: Fuente, porPagina = POR_PAGINA): Promise<Fila[]> {
  const conteo = await supabase.from(f.tabla).select("*", { count: "exact", head: true });
  if (conteo.error) throw new Error(`No se pudo contar ${f.tabla}: ${conteo.error.message}`);
  const total = conteo.count ?? 0;

  const filas: Fila[] = [];
  for (let desde = 0; ; desde += porPagina) {
    let consulta = supabase.from(f.tabla).select(f.columnas);
    for (const o of f.orden) consulta = consulta.order(o, { ascending: true });
    const { data, error } = await consulta.range(desde, desde + porPagina - 1);
    if (error) throw new Error(`No se pudo leer ${f.tabla}: ${error.message}`);
    const pagina = (data ?? []) as unknown as Fila[];
    filas.push(...pagina);
    if (pagina.length < porPagina) break;
  }
  if (filas.length < total) throw new Error(`Exportación incompleta en ${f.tabla}: ${filas.length} de ${total} filas`);
  return filas;
}

export async function leerTodo(): Promise<DatosExportacion> {
  const supabase = await crearClienteServidor();
  const entradas = await Promise.all(
    (Object.keys(FUENTES) as (keyof DatosExportacion)[]).map(async (clave) => [clave, await leerCompleto(supabase, FUENTES[clave])] as const),
  );
  const datos = Object.fromEntries(entradas) as unknown as Record<keyof DatosExportacion, Fila[]>;
  const [empresa] = datos.empresa as unknown as Fila[];
  if (!empresa) throw new Error("No se encontró la empresa");
  return { ...datos, empresa } as DatosExportacion;
}

/** Deja registrada la exportación. Falla si quien pide no es el dueño (la base decide). */
export async function registrarExportacion(resumen: Record<string, unknown>): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("registrar_exportacion", { p_resumen: resumen });
  return error ? { ok: false, error: error.message } : { ok: true };
}
