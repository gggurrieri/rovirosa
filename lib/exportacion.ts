// Exportar todos los datos de la empresa: un CSV por tema + LEEME.txt, en un ZIP.
// Funciones puras: la lectura (paginada, con la sesión del dueño) está en lib/datos-exportacion.ts.

import { armarCSV, decimal, monto, type Valor } from "./csv";
import { codigoViaje, formatearFecha, ZONA_HORARIA } from "./formato";
import { NOMBRE_MOTIVO, type MotivoBloqueo } from "./calendario";
import { NOMBRE_COBRO } from "./grilla";
import { NOMBRE_ROL } from "./usuarios";
import { NOMBRE_ESTADO, type EstadoViaje } from "./viajes";
import type { ArchivoZip } from "./zip";

export type Fila = Record<string, unknown>;

/** Lo que se lee de la base, tema por tema (cada uno ya completo, sin cortes). */
export type DatosExportacion = {
  empresa: Fila;
  viajes: Fila[];
  items: Fila[];
  saldos: Fila[];
  clientes: Fila[];
  vehiculos: Fila[];
  pagos: Fila[];
  aplicaciones: Fila[];
  recordatorios: Fila[];
  constancias: Fila[];
  constanciaItems: Fila[];
  choferes: Fila[];
  unidades: Fila[];
  tarifas: Fila[];
  tarifasConsumo: Fila[];
  bloqueos: Fila[];
  gastos: Fila[];
  controles?: Fila[];
  mantenimientos?: Fila[];
  cotizaciones?: Fila[];
  usuarios: Fila[];
  auditoria: Fila[];
};

// --- Formato de cada valor ---------------------------------------------------

const texto = (v: unknown): Valor => (v === null || v === undefined ? null : typeof v === "object" ? JSON.stringify(v) : (v as string | number | boolean));
const fecha = (v: unknown): Valor => (v ? formatearFecha(String(v)) : null);
const fechaHoraAR = new Intl.DateTimeFormat("es-AR", {
  timeZone: ZONA_HORARIA, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
/** Timestamp → "23/11/2026 14:05" (hora de Buenos Aires). */
export const fechaHora = (v: unknown): Valor => (v ? fechaHoraAR.format(new Date(String(v))).replace(",", "") : null);
const plata = (v: unknown): Valor => (v === null || v === undefined ? null : monto(Number(v)));
const moneda = (v: unknown): Valor => (v === "USD" ? "US$" : v === "ARS" ? "$" : texto(v));

/** id → nombre legible, para no dejar uuids sueltos en las planillas. */
function indice(filas: Fila[], clave: string, nombre: (f: Fila) => string): Map<string, string> {
  return new Map(filas.map((f) => [String(f[clave]), nombre(f)]));
}
const buscar = (mapa: Map<string, string>, id: unknown): Valor => (id ? (mapa.get(String(id)) ?? "(no disponible)") : null);

/** Nombres de la base → palabras del día a día, para el historial de cambios. */
const NOMBRE_TABLA: Record<string, string> = {
  viajes: "Viaje", items_viaje: "Auto del viaje", pagos: "Pago", aplicaciones_pago: "Aplicación de pago", tarifas: "Tarifa",
  unidades: "Unidad", choferes: "Chofer", empresas: "Empresa", perfiles: "Usuario", invitaciones: "Invitación",
  recordatorios: "Recordatorio", bloqueos_disponibilidad: "Bloqueo", calendario_tokens: "Calendario en Google",
  links_entrega: "Link del chofer", constancias: "Constancia", gastos: "Gasto", exportacion: "Exportación de datos",
  controles_mantenimiento: "Plan de mantenimiento", mantenimientos: "Mantenimiento", seguimiento_links: "Link de seguimiento",
};
const NOMBRE_ACCION: Record<string, string> = { INSERT: "Alta", UPDATE: "Cambio", DELETE: "Baja", EXPORTAR: "Exportación" };

// --- Archivos ----------------------------------------------------------------

export function archivosExportacion(d: DatosExportacion, generadoEn: Date): ArchivoZip[] {
  const usuarios = indice(d.usuarios, "user_id", (u) => String(u.nombre));
  const clientes = indice(d.clientes, "id", (c) => String(c.nombre));
  const unidades = indice(d.unidades, "id", (u) => String(u.nombre));
  const choferes = indice(d.choferes, "id", (c) => String(c.nombre));
  const viajes = indice(d.viajes, "id", (v) => codigoViaje(Number(v.numero)));
  const tarifas = indice(d.tarifas, "id", (t) => `${t.origen} → ${t.destino}`);
  const vehiculos = indice(d.vehiculos, "id", (v) => [v.marca, v.modelo, v.anio].filter(Boolean).join(" ") + (v.dominio ? ` (${v.dominio})` : ""));
  const saldos = new Map(d.saldos.map((s) => [String(s.id), s]));
  const pagos = new Map(d.pagos.map((p) => [String(p.id), p]));
  const constancias = new Map(d.constancias.map((c) => [String(c.id), c]));
  const autoDe = (itemId: unknown) => {
    const s = saldos.get(String(itemId));
    return s ? `${s.vehiculo ?? "Auto"} (viaje ${codigoViaje(Number(s.viaje_numero))})` : "(no disponible)";
  };

  const e = d.empresa;
  const archivos: { nombre: string; encabezado: string[]; filas: Valor[][] }[] = [
    {
      nombre: "empresa.csv",
      encabezado: ["Nombre", "CUIT", "Días para vencer", "1.er recordatorio (días)", "2.º recordatorio (días)", "Aviso al dueño (días)", "Datos para cobrar", "Mensaje 1.er recordatorio", "Mensaje 2.º recordatorio", "Bloqueo dueño (min)", "Bloqueo administrativo (min)", "Alta"],
      filas: [[texto(e.nombre), texto(e.cuit), texto(e.dias_vencimiento), texto(e.recordatorio_1_dias), texto(e.recordatorio_2_dias), texto(e.aviso_dueno_dias), texto(e.datos_cobro), texto(e.mensaje_recordatorio), texto(e.mensaje_recordatorio_2), texto(e.bloqueo_minutos_dueno), texto(e.bloqueo_minutos_administrativo), fechaHora(e.creado_en)]],
    },
    {
      nombre: "viajes.csv",
      encabezado: ["Código", "Número anterior", "Salida", "Llegada estimada", "Origen", "Destino", "Ruta (tarifa)", "Unidad", "Chofer", "Estado", "Km salida", "Km regreso", "Vuelve vacío", "Notas", "Cargado por", "Alta"],
      filas: d.viajes.map((v) => [codigoViaje(Number(v.numero)), texto(v.numero_anterior), fecha(v.fecha_salida), fecha(v.fecha_llegada_estimada), texto(v.origen), texto(v.destino), buscar(tarifas, v.tarifa_id), buscar(unidades, v.unidad_id), buscar(choferes, v.chofer_id), NOMBRE_ESTADO[v.estado as EstadoViaje] ?? texto(v.estado), texto(v.km_salida), texto(v.km_regreso), texto(v.vuelve_vacio), texto(v.notas), buscar(usuarios, v.creado_por), fechaHora(v.creado_en)]),
    },
    {
      nombre: "autos.csv",
      encabezado: ["Viaje", "Salida", "Origen", "Destino", "Cliente", "Auto", "Moneda", "Precio", "Cobrado", "Saldo", "Estado de cobro", "Vencido", "Entregado el", "Cancelado", "Retiro: dirección", "Retiro: contacto", "Se entrega en", "Entrega: contacto", "Fecha que pidió el cliente", "Margen (días)", "Notas", "Id del auto en el viaje"],
      filas: d.items.map((i) => {
        const s = saldos.get(String(i.id)) ?? {};
        return [texto(s.viaje_numero ? codigoViaje(Number(s.viaje_numero)) : buscar(viajes, i.viaje_id)), fecha(s.fecha_salida), texto(s.origen), texto(s.destino), buscar(clientes, i.cliente_id), buscar(vehiculos, i.vehiculo_id), moneda(i.moneda), plata(i.precio_centavos), plata(s.cobrado_centavos), i.cancelado ? null : plata(s.saldo_centavos), NOMBRE_COBRO[s.estado_cobro as keyof typeof NOMBRE_COBRO] ?? texto(s.estado_cobro), texto(s.vencido), fecha(i.fecha_entrega), texto(i.cancelado), texto(i.retiro_direccion), texto(i.retiro_contacto), texto(i.entrega_direccion), texto(i.entrega_contacto), fecha(i.fecha_deseada), i.fecha_deseada ? texto(i.flexibilidad_dias) : null, texto(i.notas), texto(i.id)];
      }),
    },
    {
      nombre: "clientes.csv",
      encabezado: ["Nombre", "Tipo", "CUIT", "WhatsApp", "Email", "Ciudad", "Notas", "Activo", "Alta"],
      filas: d.clientes.map((c) => [texto(c.nombre), texto(c.tipo), texto(c.cuit), texto(c.whatsapp), texto(c.email), texto(c.ciudad), texto(c.notas), texto(c.activo), fechaHora(c.creado_en)]),
    },
    {
      nombre: "vehiculos.csv",
      encabezado: ["Cliente", "Marca", "Modelo", "Año", "Patente", "N.º de chasis", "Moneda valor", "Valor declarado", "Alta"],
      filas: d.vehiculos.map((v) => [buscar(clientes, v.cliente_id), texto(v.marca), texto(v.modelo), texto(v.anio), texto(v.dominio), texto(v.vin), moneda(v.moneda_valor), plata(v.valor_declarado_centavos), fechaHora(v.creado_en)]),
    },
    {
      nombre: "pagos.csv",
      encabezado: ["Fecha", "Cliente", "Moneda", "Monto", "Medio", "Titular", "Comprobante", "Notas", "Cargado por", "Alta", "Anulado el", "Motivo de anulación", "Anulado por", "Id del pago"],
      filas: d.pagos.map((p) => [fecha(p.fecha), buscar(clientes, p.cliente_id), moneda(p.moneda), plata(p.monto_centavos), texto(p.medio), texto(p.titular), p.comprobante_path ? "Sí" : "No", texto(p.notas), buscar(usuarios, p.creado_por), fechaHora(p.creado_en), fechaHora(p.anulado_en), texto(p.anulado_motivo), buscar(usuarios, p.anulado_por), texto(p.id)]),
    },
    {
      nombre: "aplicaciones_pago.csv",
      encabezado: ["Fecha del pago", "Cliente", "Auto", "Moneda", "Monto aplicado", "Aplicado el", "Desaplicado el", "Motivo", "Desaplicado por", "Id del pago", "Id del auto en el viaje"],
      filas: d.aplicaciones.map((a) => {
        const p = pagos.get(String(a.pago_id)) ?? {};
        return [fecha(p.fecha), buscar(clientes, p.cliente_id), autoDe(a.item_id), moneda(p.moneda), plata(a.monto_centavos), fechaHora(a.creado_en), fechaHora(a.desaplicado_en), texto(a.desaplicado_motivo), buscar(usuarios, a.desaplicado_por), texto(a.pago_id), texto(a.item_id)];
      }),
    },
    {
      nombre: "recordatorios.csv",
      encabezado: ["Fecha y hora", "Cliente", "Canal", "Etapa", "Saldo $", "Saldo US$", "Autos", "Hecho por"],
      filas: d.recordatorios.map((r) => [fechaHora(r.enviado_en), buscar(clientes, r.cliente_id), r.canal === "llamada" ? "Llamada" : "WhatsApp", texto(r.etapa), plata(r.saldo_ars), plata(r.saldo_usd), texto(r.autos), buscar(usuarios, r.enviado_por)]),
    },
    {
      nombre: "constancias.csv",
      encabezado: ["Número", "Viaje", "Cliente", "Recibió", "DNI", "Observaciones", "Fecha", "Entregado a las", "Cargada por", "Anulada el", "Motivo de anulación", "Anulada por"],
      filas: d.constancias.map((c) => [texto(c.numero), texto(c.viaje_numero ? codigoViaje(Number(c.viaje_numero)) : null), texto(c.cliente), texto(c.receptor_nombre), texto(c.receptor_dni), texto(c.observaciones), fecha(c.fecha), fechaHora(c.entregado_en), texto(c.cargada_por), fechaHora(c.anulada_en), texto(c.anulada_motivo), texto(c.anulada_por)]),
    },
    {
      nombre: "constancias_autos.csv",
      encabezado: ["Constancia", "Auto", "Anulado", "Id del auto en el viaje"],
      filas: d.constanciaItems.map((ci) => [texto(constancias.get(String(ci.constancia_id))?.numero ?? "(no disponible)"), autoDe(ci.item_id), texto(ci.anulado), texto(ci.item_id)]),
    },
    {
      nombre: "choferes.csv",
      encabezado: ["Nombre", "Teléfono", "Activo", "Alta"],
      filas: d.choferes.map((c) => [texto(c.nombre), texto(c.telefono), texto(c.activo), fechaHora(c.creado_en)]),
    },
    {
      nombre: "unidades.csv",
      encabezado: ["Nombre", "Patente", "Tipo", "Capacidad (autos)", "Chofer habitual", "Km actuales", "Service cada (km)", "Activa", "Alta"],
      filas: d.unidades.map((u) => [texto(u.nombre), texto(u.patente), texto(u.tipo), texto(u.capacidad_autos), buscar(choferes, u.chofer_habitual_id), texto(u.km_actuales), texto(u.intervalo_service_km), texto(u.activa), fechaHora(u.creado_en)]),
    },
    {
      nombre: "tarifas.csv",
      encabezado: ["Origen", "Destino", "Km", "Moneda", "Precio base", "Activa", "Alta"],
      filas: d.tarifas.map((t) => [texto(t.origen), texto(t.destino), texto(t.km), moneda(t.moneda), plata(t.precio_base_centavos), texto(t.activa), fechaHora(t.creado_en)]),
    },
    {
      nombre: "tarifas_consumo.csv",
      encabezado: ["Ruta", "Unidad", "Litros esperados"],
      filas: d.tarifasConsumo.map((t) => [buscar(tarifas, t.tarifa_id), buscar(unidades, t.unidad_id), decimal(t.litros_esperados as number | null)]),
    },
    {
      nombre: "bloqueos.csv",
      encabezado: ["Desde", "Hasta", "Unidad", "Chofer", "Motivo", "Notas", "Cargado por", "Alta", "Anulado el", "Motivo de anulación", "Anulado por"],
      filas: d.bloqueos.map((b) => [fecha(b.desde), fecha(b.hasta), buscar(unidades, b.unidad_id), buscar(choferes, b.chofer_id), NOMBRE_MOTIVO[b.motivo as MotivoBloqueo] ?? texto(b.motivo), texto(b.notas), buscar(usuarios, b.creado_por), fechaHora(b.creado_en), fechaHora(b.anulado_en), texto(b.anulado_motivo), buscar(usuarios, b.anulado_por)]),
    },
    {
      nombre: "gastos.csv",
      encabezado: ["Fecha", "Viaje", "Unidad", "Chofer", "Tipo", "Monto", "Litros", "Km tablero", "Detalle", "Cargado por", "Revisión", "Nota de revisión", "Alta", "Anulado el", "Motivo de anulación", "Moneda del ticket", "Monto en la moneda", "Cotización"],
      filas: (d.gastos ?? []).map((g) => [
        fecha(g.fecha), buscar(viajes, g.viaje_id), buscar(unidades, g.unidad_id), buscar(choferes, g.chofer_id), texto(g.tipo),
        plata(g.monto_centavos), decimal(g.litros as number | null), texto(g.km_tablero), texto(g.detalle),
        g.link_id ? "Chofer (link)" : buscar(usuarios, g.registrado_por), texto(g.revision), texto(g.revision_nota),
        fechaHora(g.creado_en), fechaHora(g.anulado_en), texto(g.anulado_motivo),
        texto(g.moneda ?? "ARS"), plata(g.monto_moneda_centavos), decimal(g.cotizacion == null ? null : Number(g.cotizacion)),
      ]),
    },
    {
      nombre: "mantenimiento_plan.csv",
      encabezado: ["Unidad", "Control", "Cada km", "Cada meses", "Último (fecha)", "Último (km)", "Avisar a los km", "Avisar a los días", "Activo", "Alta"],
      filas: (d.controles ?? []).map((c) => [buscar(unidades, c.unidad_id), texto(c.nombre), texto(c.cada_km), texto(c.cada_meses), fecha(c.ultimo_fecha), texto(c.ultimo_km), texto(c.aviso_km), texto(c.aviso_dias), texto(c.activo), fechaHora(c.creado_en)]),
    },
    {
      nombre: "mantenimientos.csv",
      encabezado: ["Fecha", "Unidad", "Control", "Km", "Costo", "Taller", "Detalle", "Cargado por", "Alta", "Anulado el", "Motivo de anulación"],
      filas: (d.mantenimientos ?? []).map((m) => {
        const control = (d.controles ?? []).find((c) => c.id === m.control_id);
        return [fecha(m.fecha), buscar(unidades, m.unidad_id), control ? texto(control.nombre) : null, texto(m.km), plata(m.monto_centavos), texto(m.proveedor), texto(m.detalle), buscar(usuarios, m.registrado_por), fechaHora(m.creado_en), fechaHora(m.anulado_en), texto(m.anulado_motivo)];
      }),
    },
    {
      nombre: "cotizaciones.csv",
      encabezado: ["Moneda", "Pesos por unidad", "Actualizada"],
      filas: (d.cotizaciones ?? []).map((c) => [texto(c.moneda), decimal(Number(c.valor)), fechaHora(c.actualizado_en)]),
    },
    {
      nombre: "usuarios.csv",
      encabezado: ["Nombre", "Rol", "Activo", "Alta"],
      filas: d.usuarios.map((u) => [texto(u.nombre), NOMBRE_ROL[u.rol as keyof typeof NOMBRE_ROL] ?? texto(u.rol), texto(u.activo), fechaHora(u.creado_en)]),
    },
    {
      nombre: "historial_de_cambios.csv",
      encabezado: ["Fecha y hora", "Tabla", "Acción", "Usuario", "Motivo", "Antes", "Después", "Id del registro"],
      filas: d.auditoria.map((a) => [fechaHora(a.en), NOMBRE_TABLA[String(a.tabla)] ?? texto(a.tabla), NOMBRE_ACCION[String(a.accion)] ?? texto(a.accion), texto(a.usuario), texto(a.motivo), texto(a.antes), texto(a.despues), texto(a.registro_id)]),
    },
  ];

  const csvs = archivos.map((a) => ({ nombre: a.nombre, contenido: armarCSV(a.encabezado, a.filas), filas: a.filas.length }));
  return [{ nombre: "LEEME.txt", contenido: leeme(String(e.nombre ?? ""), generadoEn, csvs) }, ...csvs.map(({ nombre, contenido }) => ({ nombre, contenido }))];
}

function leeme(empresa: string, generadoEn: Date, csvs: { nombre: string; filas: number }[]): string {
  const lineas = [
    `Datos de ${empresa} exportados de TrakRoad`,
    `Generado el ${fechaHora(generadoEn.toISOString())} (hora de Buenos Aires).`,
    "",
    "Cada archivo .csv se abre con Excel o Google Sheets: separador \";\", montos con coma decimal y fechas dd/mm/aaaa.",
    "Los montos están en la moneda de la columna \"Moneda\" ($ = pesos, US$ = dólares). Un auto cancelado no tiene saldo.",
    "Si Excel muestra un teléfono o un CUIT como 5,49E+12, abrí el archivo con Datos → Desde texto/CSV y marcá esa columna como Texto.",
    "",
    "Archivos (cantidad de filas):",
    ...csvs.map((c) => `- ${c.nombre}: ${c.filas}`),
    "",
    "Qué no incluye:",
    "- Las imágenes de las firmas y los archivos de los comprobantes: cada constancia en PDF y cada comprobante se siguen bajando desde la app.",
    "- Los links secretos (del chofer, del calendario y de las constancias) y los emails de los usuarios.",
    "",
    "Cuidado: constancias.csv (y el historial de cambios) tienen nombre y DNI de quienes recibieron autos, y clientes.csv",
    "y choferes.csv tienen teléfonos y emails: son datos personales (Ley 25.326).",
    "Guardá este archivo en un lugar seguro y no lo compartas.",
    "",
    "Cada tema se lee por separado: si alguien cargó algo mientras se exportaba, puede faltar en algún archivo. Volvé a exportar para tener todo.",
  ];
  return lineas.join("\r\n");
}

/** Nombre del ZIP: "trakroad-datos-2026-11-30.zip". */
export const nombreZip = (hoyIso: string) => `trakroad-datos-${hoyIso}.zip`;
