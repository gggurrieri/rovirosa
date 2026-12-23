/**
 * Notificaciones en el celular (Web Push, migración 20270105000000). La base decide QUÉ avisar y
 * a quién (generar_notificaciones); acá se arma el texto que se ve con el celular bloqueado.
 * Nunca lleva DNI, teléfonos ni el nombre de quien recibe un auto. El único nombre es el del cliente
 * que pagó (aviso de pago) o que pidió lugar (aviso de pedido de lugar, 20270122: cliente, lugares,
 * ciudad de destino y día; nunca montos ni direcciones). Con «No mostrar montos», la base ya no manda
 * los montos, así que el texto no puede tener plata. Los avisos nuevos (20270106): pagos, entregas,
 * viajes agregados y mantenimiento.
 */
import { z } from "zod";
import { codigoViaje, formatearPlata, type Moneda } from "./formato";
import { diaCorto } from "./salidas";

export type TipoNotificacion = "resumen_cobros" | "proximo_viaje" | "prueba" | "pago_recibido" | "auto_entregado" | "viaje_agregado" | "mantenimiento" | "pedido_lugar";

/** Lo que el service worker recibe y muestra. */
export type ContenidoPush = { titulo: string; cuerpo: string; url: string; tag: string };

/** Solo servicios de push conocidos (igual que endpoint_push_valido() en la base). */
const ENDPOINT = /^https:\/\/(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)\/\S+$/;
export const endpointPermitido = (endpoint: string) => endpoint.length <= 1000 && ENDPOINT.test(endpoint);

const monto = z.number().int().nonnegative().optional();
const montos = z.strictObject({ ARS: monto, USD: monto });
const datosResumen = z.object({
  clientes: z.number().int().nonnegative(),
  vencidos: z.number().int().nonnegative().default(0),
  montos: montos.optional(),
});
const datosViajes = z.object({
  viajes: z
    .array(
      z.object({
        numero: z.number().int(),
        origen: z.string(),
        destino: z.string(),
        unidad: z.string().nullable().optional(),
        autos: z.number().int().nonnegative(),
        cuando: z.enum(["hoy", "manana"]).optional(),
      }),
    )
    .min(1),
});

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Pesos sin centavos: en el aviso alcanza con el número redondo. */
const plataRedonda = (centavos: number, moneda: Moneda) => formatearPlata(Math.round(centavos / 100) * 100, moneda);

function textoMontos(m: Partial<Record<Moneda, number>>): string | null {
  // Menos de medio peso (o dólar) redondea a 0: no se muestra «$ 0».
  const partes = (["ARS", "USD"] as const).filter((k) => Math.round((m[k] ?? 0) / 100) > 0).map((k) => plataRedonda(m[k] ?? 0, k));
  return partes.length ? partes.join(" y ") : null;
}

/** «💸 Cobros pendientes» / «Te deben $ 4.600.000 de 3 clientes · 1 vencido». */
export function textoResumenCobros(datos: unknown): { titulo: string; cuerpo: string } {
  const d = datosResumen.parse(datos);
  const clientes = plural(d.clientes, "cliente", "clientes");
  const vencidos = d.vencidos > 0 ? ` · ${plural(d.vencidos, "vencido", "vencidos")}` : "";
  const plata = d.montos ? textoMontos(d.montos) : null;
  const cuerpo = plata ? `Te deben ${plata} de ${clientes}${vencidos}` : `Tenés cobros pendientes de ${clientes}${vencidos}`;
  return { titulo: "💸 Cobros pendientes", cuerpo };
}

const ruta = (v: { numero: number; origen: string; destino: string }) => `${codigoViaje(v.numero)} ${v.origen} → ${v.destino}`;

/** Uno: «🚛 Mañana sale el viaje V-0012» / «Buenos Aires → Rosario · Mosquito 1 · 3 autos». Varios: uno solo con la lista. */
export function textoProximoViaje(datos: unknown): { titulo: string; cuerpo: string } {
  const { viajes } = datosViajes.parse(datos);
  if (viajes.length === 1) {
    const v = viajes[0];
    return {
      titulo: `🚛 Mañana sale el viaje ${codigoViaje(v.numero)}`,
      cuerpo: `${v.origen} → ${v.destino} · ${v.unidad || "Sin unidad asignada"} · ${plural(v.autos, "auto", "autos")}`,
    };
  }
  const [a, b] = viajes.slice(0, 2).map(ruta);
  const resto = viajes.length - 2;
  return { titulo: `🚛 Mañana salen ${viajes.length} viajes`, cuerpo: resto > 0 ? `${a}, ${b} y ${resto} más` : `${a} y ${b}` };
}

/** «A y B» / «A, B y 3 más». */
function lista(items: string[]): string {
  const [a, b] = items;
  if (items.length === 1) return a;
  if (items.length === 2) return `${a} y ${b}`;
  return `${a}, ${b} y ${items.length - 2} más`;
}

const corto = (t: string, max = 40) => (t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t);

const datosPagos = z.object({
  pagos: z
    .array(
      z.object({
        cliente: z.string().min(1),
        monto: z.number().int().nonnegative().optional(),
        moneda: z.enum(["ARS", "USD"]).optional(),
      }),
    )
    .min(1),
});

/** «💵 Entró un pago» / «$ 1.250.000 de Juan Pérez». Sin montos: «De Juan Pérez». */
export function textoPagos(datos: unknown): { titulo: string; cuerpo: string } {
  const { pagos } = datosPagos.parse(datos);
  const clientes = lista([...new Set(pagos.map((p) => corto(p.cliente.trim())))]);
  const montos: Partial<Record<Moneda, number>> = {};
  for (const p of pagos) if (p.monto !== undefined && p.moneda) montos[p.moneda] = (montos[p.moneda] ?? 0) + p.monto;
  const plata = textoMontos(montos);
  const titulo = pagos.length === 1 ? "💵 Entró un pago" : `💵 Entraron ${pagos.length} pagos`;
  return { titulo, cuerpo: plata ? `${plata} de ${clientes}` : `De ${clientes}` };
}

// Sin nombre ni DNI de quien recibe: el esquema descarta cualquier otro campo.
const auto = z.object({ dominio: z.string().nullish(), marca: z.string().nullish(), modelo: z.string().nullish() });
const datosEntregas = z.object({
  entregas: z.array(z.object({ viaje: z.number().int(), autos: z.array(auto).min(1) })).min(1),
  /** Todas sus constancias ya se le mandaron al cliente (datos_notificacion, 20270120000000). */
  mandadas: z.boolean().optional(),
});
const nombreAuto = (a: z.infer<typeof auto>) => [a.marca, a.modelo].filter(Boolean).join(" ").trim();
const etiquetaAuto = (a: z.infer<typeof auto>) => corto(a.dominio?.trim() || nombreAuto(a) || "Auto", 30);

/** Lo primero que se lee del aviso: la constancia firmada todavía no le llegó al cliente (entrega 2). */
export const MANDAR_CONSTANCIA = "Mandale la constancia al cliente";

/**
 * «✅ Viaje V-0012: auto entregado» / «Mandale la constancia al cliente · AB123CD · Ford Focus».
 * Varios autos o viajes: uno solo con la lista. Si ya se mandaron todas las constancias, no lo pide.
 */
export function textoEntregas(datos: unknown): { titulo: string; cuerpo: string } {
  const { entregas, mandadas } = datosEntregas.parse(datos);
  const autos = entregas.flatMap((e) => e.autos);
  const pedir = (t: string, pedido = MANDAR_CONSTANCIA) => (mandadas ? t : `${pedido} · ${t}`);
  if (entregas.length === 1) {
    const { viaje } = entregas[0];
    if (autos.length === 1) {
      const a = autos[0];
      const auto = a.dominio?.trim() && nombreAuto(a) ? `${corto(a.dominio.trim(), 30)} · ${corto(nombreAuto(a), 30)}` : etiquetaAuto(a);
      return { titulo: `✅ Viaje ${codigoViaje(viaje)}: auto entregado`, cuerpo: pedir(auto) };
    }
    return { titulo: `✅ Viaje ${codigoViaje(viaje)}: ${autos.length} autos entregados`, cuerpo: pedir(lista(autos.map(etiquetaAuto))) };
  }
  return {
    titulo: `✅ ${plural(autos.length, "auto entregado", "autos entregados")}`,
    cuerpo: pedir(`Viajes ${lista(entregas.map((e) => codigoViaje(e.viaje)))}`, "Mandales las constancias a los clientes"),
  };
}

/**
 * A dónde lleva el aviso de entrega: un solo viaje («/viajes/{id}») → sus constancias; varios
 * («/viajes») → Viajes filtrado por constancias sin mandar (si ya se mandaron, la lista de siempre).
 */
export function urlEntregas(url: string, datos?: unknown): string {
  const mandadas = typeof datos === "object" && datos !== null && (datos as { mandadas?: unknown }).mandadas === true;
  if (/^\/viajes\/[0-9a-f-]{36}$/i.test(url)) return `${url}#constancias`;
  if (url === "/viajes" && !mandadas) return "/viajes?falta=constancia";
  return url;
}

/** Un viaje para mañana que apareció después del aviso de las 19. */
export function textoViajeAgregado(datos: unknown): { titulo: string; cuerpo: string } {
  const { viajes } = datosViajes.parse(datos);
  // Lo cargado de noche para el día siguiente sale a la mañana: ya es «para hoy».
  const hoy = viajes.filter((v) => v.cuando === "hoy").length;
  const para = hoy === 0 ? "para mañana" : hoy === viajes.length ? "para hoy" : "para hoy y mañana";
  if (viajes.length === 1) {
    const v = viajes[0];
    return {
      titulo: `🚛 Se agregó un viaje ${para}`,
      cuerpo: `${ruta(v)} · ${v.unidad || "Sin unidad asignada"} · ${plural(v.autos, "auto", "autos")}`,
    };
  }
  return { titulo: `🚛 Se agregaron ${viajes.length} viajes ${para}`, cuerpo: lista(viajes.map(ruta)) };
}

const control = z.object({
  unidad: z.string(),
  control: z.string(),
  estado: z.enum(["proximo", "vencido"]),
  por: z.enum(["km", "dias"]).nullish(),
  faltan_km: z.number().int().nullish(),
  faltan_dias: z.number().int().nullish(),
});
const datosMantenimiento = z.object({ controles: z.array(control).min(1) });
const km = new Intl.NumberFormat("es-AR");

function textoControl(c: z.infer<typeof control>): string {
  const quien = `${corto(c.unidad, 30)}: ${corto(c.control, 30)}`;
  if (c.estado === "vencido") return `${quien} vencido`;
  if (c.por === "km" && c.faltan_km != null) return `${quien} en ${km.format(c.faltan_km)} km`;
  const d = c.faltan_dias ?? 0;
  return `${quien} ${d <= 0 ? "vence hoy" : d === 1 ? "vence mañana" : `vence en ${d} días`}`;
}

/** «🔧 Mantenimiento vencido» / «Mosquito 1: RTO / VTV vencido». Varios: uno solo con la lista. */
export function textoMantenimiento(datos: unknown): { titulo: string; cuerpo: string } {
  const { controles } = datosMantenimiento.parse(datos);
  if (controles.length === 1) {
    const c = controles[0];
    return { titulo: c.estado === "vencido" ? "🔧 Mantenimiento vencido" : "🔧 Mantenimiento próximo", cuerpo: textoControl(c) };
  }
  return { titulo: `🔧 ${controles.length} avisos de mantenimiento`, cuerpo: lista(controles.map(textoControl)) };
}

// Pedidos de lugar desde el link de seguimiento: sin direcciones (la base manda solo la ciudad).
const datosPedidos = z.object({
  pedidos: z
    .array(
      z.object({
        cliente: z.string().min(1),
        lugares: z.number().int().positive(),
        destino: z.string().nullish(),
        salida: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      }),
    )
    .min(1),
});

/** «🙋 Pedido de lugar» / «Concesionaria Norte · 2 autos · Córdoba, jue 14/01». Varios: «🙋 3 pedidos de lugar» con la lista. */
export function textoPedidosLugar(datos: unknown): { titulo: string; cuerpo: string } {
  const { pedidos } = datosPedidos.parse(datos);
  if (pedidos.length === 1) {
    const p = pedidos[0];
    const dia = diaCorto(p.salida, p.salida);
    const cuando = p.destino?.trim() ? `${corto(p.destino.trim(), 30)}, ${dia}` : dia;
    return { titulo: "🙋 Pedido de lugar", cuerpo: `${corto(p.cliente.trim())} · ${plural(p.lugares, "auto", "autos")} · ${cuando}` };
  }
  return { titulo: `🙋 ${pedidos.length} pedidos de lugar`, cuerpo: lista([...new Set(pedidos.map((p) => corto(p.cliente.trim())))]) };
}

/** El contenido de una notificación. Si los datos vienen mal, no se manda (null). */
export function contenidoPush(n: { id?: string; tipo: string; datos: unknown; url: string }): ContenidoPush | null {
  if (!/^\/[a-z]/.test(n.url)) return null;
  // Pagos, entregas y viajes agregados: cada aviso es distinto y no reemplaza al anterior en el celular.
  const propia = (tipo: string) => (n.id ? `${tipo}-${n.id}` : tipo);
  try {
    if (n.tipo === "resumen_cobros") return { ...textoResumenCobros(n.datos), url: n.url, tag: "resumen_cobros" };
    if (n.tipo === "proximo_viaje") return { ...textoProximoViaje(n.datos), url: n.url, tag: "proximo_viaje" };
    if (n.tipo === "pago_recibido") return { ...textoPagos(n.datos), url: n.url, tag: propia("pago_recibido") };
    if (n.tipo === "auto_entregado") return { ...textoEntregas(n.datos), url: urlEntregas(n.url, n.datos), tag: propia("auto_entregado") };
    if (n.tipo === "viaje_agregado") return { ...textoViajeAgregado(n.datos), url: n.url, tag: propia("viaje_agregado") };
    if (n.tipo === "mantenimiento") return { ...textoMantenimiento(n.datos), url: n.url, tag: "mantenimiento" };
    if (n.tipo === "pedido_lugar") return { ...textoPedidosLugar(n.datos), url: n.url, tag: propia("pedido_lugar") };
    if (n.tipo === "prueba") return { titulo: "TrakRoad", cuerpo: "✅ Las notificaciones andan en este dispositivo", url: n.url, tag: propia("prueba") };
  } catch {
    return null;
  }
  return null;
}

/** ¿El servicio de push dice que esa suscripción ya no existe? (el navegador la borró). */
export const suscripcionVencida = (status: number | undefined) => status === 404 || status === 410;

/** Preferencias de cada usuario (mis_preferencias_notificacion). */
export type PreferenciasNotificacion = {
  resumen_cobros: boolean;
  proximo_viaje: boolean;
  ocultar_montos: boolean;
  pagos: boolean;
  entregas: boolean;
  mantenimiento: boolean;
  /** Pedidos de lugar desde el link de seguimiento (de entrada, solo el dueño). */
  pedidos: boolean;
  silencio_desde: number;
  silencio_hasta: number;
};

export const PREFERENCIAS_POR_DEFECTO: PreferenciasNotificacion = {
  resumen_cobros: false,
  proximo_viaje: true,
  ocultar_montos: false,
  pagos: false,
  entregas: true,
  mantenimiento: true,
  pedidos: false,
  silencio_desde: 22,
  silencio_hasta: 8,
};

const hora = z.number().int().min(0).max(23);
export const esquemaPreferencias = z.object({
  resumen_cobros: z.boolean(),
  proximo_viaje: z.boolean(),
  ocultar_montos: z.boolean(),
  pagos: z.boolean(),
  entregas: z.boolean(),
  mantenimiento: z.boolean(),
  pedidos: z.boolean(),
  silencio_desde: hora,
  silencio_hasta: hora,
});

/** Ejemplos para la pantalla (cambian al instante con «No mostrar montos»). */
export function ejemplos(ocultarMontos: boolean) {
  const resumen = textoResumenCobros(ocultarMontos ? { clientes: 3, vencidos: 1 } : { clientes: 3, vencidos: 1, montos: { ARS: 460000000 } });
  const viaje = textoProximoViaje({ viajes: [{ numero: 12, origen: "Buenos Aires", destino: "Rosario", unidad: "Mosquito 1", autos: 3 }] });
  const pago = textoPagos({ pagos: [ocultarMontos ? { cliente: "Juan Pérez" } : { cliente: "Juan Pérez", monto: 125000000, moneda: "ARS" }] });
  const entrega = textoEntregas({ entregas: [{ viaje: 12, autos: [{ dominio: "AB123CD", marca: "Ford", modelo: "Focus" }] }] });
  const mantenimiento = textoMantenimiento({ controles: [{ unidad: "Mosquito 1", control: "RTO / VTV", estado: "proximo", por: "dias", faltan_dias: 10 }] });
  const pedido = textoPedidosLugar({ pedidos: [{ cliente: "Juan Pérez", lugares: 2, destino: "Córdoba", salida: "2027-01-14" }] });
  return { resumen, viaje, pago, entrega, mantenimiento, pedido };
}

/** Qué puede hacer este navegador. iPhone: solo con la app instalada en la pantalla de inicio. */
export type SoportePush = "si" | "iphone_sin_instalar" | "no";
export function soportePush(e: { tienePush: boolean; esIOS: boolean; instalada: boolean }): SoportePush {
  if (e.esIOS && !e.instalada) return "iphone_sin_instalar";
  return e.tienePush ? "si" : "no";
}

/** Igual que en_silencio() en la base: desde = hasta es sin silencio; puede cruzar la medianoche. */
export function enSilencio(hora: number, desde: number, hasta: number): boolean {
  if (desde === hasta) return false;
  return desde < hasta ? hora >= desde && hora < hasta : hora >= desde || hora < hasta;
}

/**
 * ¿Un aviso que sale desde `hora` puede llegar hoy? La función programada corre de 9 a 23 h y
 * manda en la primera corrida fuera del silencio. Si el silencio tapa todas, no llega nunca.
 */
export function llegaConSilencio(hora: number, desde: number, hasta: number): boolean {
  for (let h = Math.max(hora, 9); h <= 23; h++) if (!enSilencio(h, desde, hasta)) return true;
  return false;
}
