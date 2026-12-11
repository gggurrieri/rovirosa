/**
 * Notificaciones en el celular (Web Push, migración 20270105000000). La base decide QUÉ avisar y
 * a quién (generar_notificaciones); acá se arma el texto que se ve con el celular bloqueado.
 * Nunca lleva nombres de clientes, DNI ni teléfonos. Con «No mostrar montos», la base ya no manda
 * los montos, así que el texto no puede tener plata.
 */
import { z } from "zod";
import { formatearPlata, type Moneda } from "./formato";

export type TipoNotificacion = "resumen_cobros" | "proximo_viaje" | "prueba";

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

const ruta = (v: { numero: number; origen: string; destino: string }) => `#${v.numero} ${v.origen} → ${v.destino}`;

/** Uno: «🚛 Mañana sale el viaje #12» / «Buenos Aires → Rosario · Mosquito 1 · 3 autos». Varios: uno solo con la lista. */
export function textoProximoViaje(datos: unknown): { titulo: string; cuerpo: string } {
  const { viajes } = datosViajes.parse(datos);
  if (viajes.length === 1) {
    const v = viajes[0];
    return {
      titulo: `🚛 Mañana sale el viaje #${v.numero}`,
      cuerpo: `${v.origen} → ${v.destino} · ${v.unidad || "Sin unidad asignada"} · ${plural(v.autos, "auto", "autos")}`,
    };
  }
  const [a, b] = viajes.slice(0, 2).map(ruta);
  const resto = viajes.length - 2;
  return { titulo: `🚛 Mañana salen ${viajes.length} viajes`, cuerpo: resto > 0 ? `${a}, ${b} y ${resto} más` : `${a} y ${b}` };
}

/** El contenido de una notificación. Si los datos vienen mal, no se manda (null). */
export function contenidoPush(n: { tipo: string; datos: unknown; url: string }): ContenidoPush | null {
  if (!/^\/[a-z]/.test(n.url)) return null;
  try {
    if (n.tipo === "resumen_cobros") return { ...textoResumenCobros(n.datos), url: n.url, tag: "resumen_cobros" };
    if (n.tipo === "proximo_viaje") return { ...textoProximoViaje(n.datos), url: n.url, tag: "proximo_viaje" };
    if (n.tipo === "prueba") return { titulo: "TrakRoad", cuerpo: "✅ Las notificaciones andan en este dispositivo", url: n.url, tag: "prueba" };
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
  silencio_desde: number;
  silencio_hasta: number;
};

export const PREFERENCIAS_POR_DEFECTO: PreferenciasNotificacion = {
  resumen_cobros: false,
  proximo_viaje: true,
  ocultar_montos: false,
  silencio_desde: 22,
  silencio_hasta: 8,
};

const hora = z.number().int().min(0).max(23);
export const esquemaPreferencias = z.object({
  resumen_cobros: z.boolean(),
  proximo_viaje: z.boolean(),
  ocultar_montos: z.boolean(),
  silencio_desde: hora,
  silencio_hasta: hora,
});

/** Ejemplos para la pantalla (cambian al instante con «No mostrar montos»). */
export function ejemplos(ocultarMontos: boolean) {
  const resumen = textoResumenCobros(ocultarMontos ? { clientes: 3, vencidos: 1 } : { clientes: 3, vencidos: 1, montos: { ARS: 460000000 } });
  const viaje = textoProximoViaje({ viajes: [{ numero: 12, origen: "Buenos Aires", destino: "Rosario", unidad: "Mosquito 1", autos: 3 }] });
  return { resumen, viaje };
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
