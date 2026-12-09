/**
 * Prototipo del asistente: los viajes que el dueño reserva desde el asistente quedan como
 * "pedidos" para que el administrativo los complete. En el prototipo viven solo en este navegador
 * (sessionStorage: se borran al cerrar la app o al bloquearse) y nunca llegan a la base. La
 * versión real los guardará como viajes en borrador (docs/asistente-propuesta.md).
 */

export type Pedido = {
  id: string;
  /** Como lo nombra el asistente: "Amarok", "Mosquito 1". */
  unidad: string;
  destino: string;
  /** "AAAA-MM-DD" */
  sale: string;
  vuelve: string;
};

const CLAVE = "trakroad-pedidos-asistente";
const EVENTO = "trakroad-pedidos";

/** Suma un pedido arriba de todo; si ya hay uno de la misma unidad y día, lo reemplaza. */
export function sumarPedido(lista: readonly Pedido[], nuevo: Pedido): Pedido[] {
  return [nuevo, ...lista.filter((p) => !(p.unidad === nuevo.unidad && p.sale === nuevo.sale))];
}

/** Ya salió: quedó sin completar. */
export function pedidoVencido(p: Pedido, hoy: string): boolean {
  return p.sale < hoy;
}

/** Abre Nuevo viaje con lo que dijo el dueño ya cargado. */
export function urlCompletar(p: Pedido): string {
  const q = new URLSearchParams({ pedido: p.id, unidadNombre: p.unidad, destino: p.destino, fecha: p.sale, llegada: p.vuelve });
  return `/viajes/nuevo?${q}`;
}

const simple = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** La unidad de la empresa que corresponde al nombre que usa el asistente ("Amarok" → "Camioneta"). */
export function unidadPorNombre<U extends { id: string; nombre: string }>(unidades: readonly U[], nombre: string): U | null {
  const buscado = simple(nombre);
  const exacta = unidades.find((u) => simple(u.nombre) === buscado);
  if (exacta) return exacta;
  if (/amarok|camioneta/.test(buscado)) return unidades.find((u) => /amarok|camioneta|carro/.test(simple(u.nombre))) ?? null;
  const numero = /mosquito (\d)/.exec(buscado)?.[1];
  if (numero) return unidades.find((u) => new RegExp(`(mosquito|camion)\\D*${numero}\\b`).test(simple(u.nombre))) ?? null;
  return null;
}

/** La ruta con tarifa que va a ese destino, si existe ("Salta" ↔ "Salta"). */
export function rutaHacia<T extends { destino: string }>(tarifas: readonly T[], destino: string): T | null {
  const buscado = simple(destino);
  return tarifas.find((t) => simple(t.destino) === buscado) ?? null;
}

// ---- Guardado en el navegador (con fallas silenciosas: modo privado, almacenamiento lleno) ----

const VACIA: Pedido[] = [];
let crudo: string | null = null;
let cache: Pedido[] = VACIA;

function valido(x: unknown): x is Pedido {
  const p = x as Pedido;
  const fecha = (s: unknown) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
  return Boolean(p) && typeof p.id === "string" && typeof p.unidad === "string" && typeof p.destino === "string" && fecha(p.sale) && fecha(p.vuelve);
}

export function leerPedidos(): Pedido[] {
  let texto: string | null = null;
  try {
    texto = sessionStorage.getItem(CLAVE);
  } catch {
    return VACIA;
  }
  if (texto === crudo) return cache;
  crudo = texto;
  try {
    const datos: unknown = texto ? JSON.parse(texto) : [];
    cache = Array.isArray(datos) ? datos.filter(valido) : VACIA;
  } catch {
    cache = VACIA;
  }
  return cache;
}

function escribir(lista: Pedido[]) {
  try {
    if (lista.length) sessionStorage.setItem(CLAVE, JSON.stringify(lista));
    else sessionStorage.removeItem(CLAVE);
  } catch {
    // Sin almacenamiento: el pedido no se ve en Viajes, pero el asistente sigue andando.
  }
  window.dispatchEvent(new Event(EVENTO));
}

export function guardarPedido(p: Omit<Pedido, "id">) {
  escribir(sumarPedido(leerPedidos(), { ...p, id: `${p.unidad}-${p.sale}` }));
}

export function descartarPedido(id: string) {
  escribir(leerPedidos().filter((p) => p.id !== id));
}

export function borrarPedidos() {
  escribir([]);
}

export function suscribirPedidos(avisar: () => void): () => void {
  window.addEventListener(EVENTO, avisar);
  window.addEventListener("storage", avisar);
  return () => {
    window.removeEventListener(EVENTO, avisar);
    window.removeEventListener("storage", avisar);
  };
}

export const sinPedidos = (): Pedido[] => VACIA;
