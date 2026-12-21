// Patente y N.º de chasis de un auto. En la interfaz se dice «N.º de chasis», nunca «VIN»
// (en la base la columna se llama vin). Las mismas reglas que la base:
// normalizar_identificacion() y los CHECK de vehiculos (20270116000000_buscar_autos.sql).

export const PATENTE_MIN = 5;
export const PATENTE_MAX = 10;
export const CHASIS_MIN = 1;
export const CHASIS_MAX = 25;
/** Con 2 letras o números la base busca patente o chasis exactos; desde 3, también por parte. */
export const BUSQUEDA_MIN = 2;
export const BUSQUEDA_PARCIAL_MIN = 3;
/** buscar_autos trae 21 para saber si hay más; se muestran 20. */
export const MAXIMO_RESULTADOS = 20;

export const MENSAJE_PATENTE = `Revisá la patente: tiene que tener entre ${PATENTE_MIN} y ${PATENTE_MAX} letras y números.`;
export const MENSAJE_CHASIS = `Revisá el N.º de chasis: tiene que tener hasta ${CHASIS_MAX} letras y números.`;
export const MENSAJE_BUSQUEDA_CORTA = `Escribí al menos ${BUSQUEDA_MIN} letras o números.`;
export const AVISO_PATENTE = "No parece una patente argentina. Si es de otro país, dejala así.";
export const AYUDA_PATENTE = "Si es 0 km, dejala vacía.";

// Autos: AB 123 CD (desde 2016) y ABC 123. Motos: A 123 BCD (desde 2016) y 123 ABC.
const FORMATOS: RegExp[] = [
  /^([A-Z]{2})(\d{3})([A-Z]{2})$/,
  /^([A-Z]{3})(\d{3})$/,
  /^([A-Z])(\d{3})([A-Z]{3})$/,
  /^(\d{3})([A-Z]{3})$/,
];

// La misma tabla que translate() en normalizar_identificacion (la base). Se usa una tabla y no
// normalize("NFD") para que TS y SQL coincidan letra por letra: NFD también convertiría "Å" u
// "Ō", que la base saca.
const CON_TILDE = "ÁÀÂÄÃÉÈÊËÍÌÎÏÓÒÔÖÕÚÙÛÜÑÇáàâäãéèêëíìîïóòôöõúùûüñç";
const SIN_TILDE = "AAAAAEEEEIIIIOOOOOUUUUNCaaaaaeeeeiiiiooooouuuunc";

function sacarTildes(texto: string): string {
  let r = "";
  for (const c of texto) {
    const i = CON_TILDE.indexOf(c);
    r += i >= 0 ? SIN_TILDE[i] : c;
  }
  return r;
}

/** "áb-123 cd" → "AB123CD". Vacío (o sin letras ni números) → null. */
export function normalizarIdentificacion(texto: string | null | undefined): string | null {
  // Primero la tilde, después se sacan los demás caracteres y al final mayúsculas: así "ß" o
  // "ı" no se convierten en letras comunes (en la base, upper() no lo hace).
  const t = sacarTildes((texto ?? "").normalize("NFC")).replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  return t === "" ? null : t;
}

/** Para mostrar: "AB123CD" → "AB 123 CD", "A123BCD" → "A 123 BCD"; otras, sin tocar. */
export function formatearPatente(patente: string): string {
  const n = normalizarIdentificacion(patente) ?? "";
  for (const f of FORMATOS) {
    const m = f.exec(n);
    if (m) return m.slice(1).join(" ");
  }
  return patente;
}

/** Aviso suave (no bloquea) si la patente no tiene formato argentino de auto ni de moto. */
export function avisoPatente(patente: string | null | undefined): string | null {
  const n = normalizarIdentificacion(patente);
  if (n === null || FORMATOS.some((f) => f.test(n))) return null;
  return AVISO_PATENTE;
}

export type Identificacion = { ok: true; dominio: string | null; chasis: string | null } | { ok: false; error: string };

/** Patente y chasis opcionales, normalizados y con el largo que acepta la base. */
export function validarIdentificacion(d: { dominio?: string | null; chasis?: string | null }): Identificacion {
  const dominio = normalizarIdentificacion(d.dominio);
  const chasis = normalizarIdentificacion(d.chasis);
  if (dominio !== null && (dominio.length < PATENTE_MIN || dominio.length > PATENTE_MAX)) return { ok: false, error: MENSAJE_PATENTE };
  if (chasis !== null && (chasis.length < CHASIS_MIN || chasis.length > CHASIS_MAX)) return { ok: false, error: MENSAJE_CHASIS };
  return { ok: true, dominio, chasis };
}

/** "PATENTE|CHASIS" como version_identificacion() en la base: lo que vio la pantalla. */
export function versionIdentificacion(dominio: string | null | undefined, chasis: string | null | undefined): string {
  return `${dominio ?? ""}|${chasis ?? ""}`;
}

export type CambiosIdentificacion =
  | { ok: true; dominio: string | null; chasis: string | null; cambia: boolean; cambiaExistente: boolean }
  | { ok: false; error: string };

/**
 * Qué mandar a identificar_auto al corregir patente o chasis: null = no se tocó (la base no lo
 * pisa), "" = se borró un dato que estaba, texto = el valor nuevo normalizado.
 * cambiaExistente: se cambia o borra algo que ya estaba (con constancia firmada pide motivo).
 */
export function cambiosIdentificacion(
  original: { dominio: string | null; chasis: string | null },
  escrito: { dominio: string; chasis: string },
): CambiosIdentificacion {
  const id = validarIdentificacion(escrito);
  if (!id.ok) return id;
  const uno = (antes: string | null, ahora: string | null): string | null => (ahora === antes ? null : ahora ?? "");
  const dominio = uno(original.dominio, id.dominio);
  const chasis = uno(original.chasis, id.chasis);
  const cambiaExistente = (dominio !== null && original.dominio !== null) || (chasis !== null && original.chasis !== null);
  return { ok: true, dominio, chasis, cambia: dominio !== null || chasis !== null, cambiaExistente };
}

/** Al menos 2 letras o números, sin contar espacios, guiones ni puntos (igual que buscar_autos). */
export function esBusquedaValida(texto: string | null | undefined): boolean {
  return (normalizarIdentificacion(texto)?.length ?? 0) >= BUSQUEDA_MIN;
}

/** "Patente AB 123 CD · Chasis 8AP…", con lo que haya ("" si no hay nada). */
export function textoIdentificacion(dominio: string | null | undefined, chasis: string | null | undefined): string {
  return [dominio && `Patente ${formatearPatente(dominio)}`, chasis && `Chasis ${chasis}`].filter(Boolean).join(" · ");
}

/** Otro auto de la empresa con la misma patente o chasis (lo devuelve identificar_auto). */
export type AutoRepetido = {
  id: string;
  marca: string;
  modelo: string;
  cliente: string;
  cliente_id: string;
  patente: boolean;
  chasis: boolean;
};

/** "Ojo: esta patente ya está cargada en Ford Mustang de Juan Pérez." Avisa, no bloquea. */
export function mensajeRepetido(r: AutoRepetido): string {
  const auto = `${r.marca} ${r.modelo} de ${r.cliente}`;
  if (r.patente && r.chasis) return `Ojo: esta patente y este N.º de chasis ya están cargados en ${auto}.`;
  if (r.chasis) return `Ojo: este N.º de chasis ya está cargado en ${auto}.`;
  return `Ojo: esta patente ya está cargada en ${auto}.`;
}

/** Últimos 6 del chasis con «…» adelante, como lo devuelve constancia_publica. */
export function enmascararChasis(chasis: string | null | undefined): string | null {
  return chasis ? `…${chasis.slice(-6)}` : null;
}

/** Un auto ya cargado en la empresa (de las opciones de Nuevo viaje). */
export type AutoCargado = {
  id: string;
  marca: string;
  modelo: string;
  cliente: string;
  cliente_id: string;
  dominio: string | null;
  vin: string | null;
};

/** "Audi R8 · AB 123 CD" (o "Audi R8" si no tiene patente). */
export function nombreAuto(a: { marca: string; modelo: string; dominio?: string | null }): string {
  const nombre = `${a.marca} ${a.modelo}`.trim();
  return a.dominio ? `${nombre} · ${formatearPatente(a.dominio)}` : nombre;
}

/**
 * Busca un auto ya cargado con la misma patente o el mismo chasis (coincidencia exacta después
 * de normalizar). Si hay uno del mismo cliente, gana ese.
 */
export function buscarAutoCargado<T extends AutoCargado>(
  autos: T[],
  d: { dominio?: string | null; chasis?: string | null },
  clienteId?: string,
): T | null {
  const dominio = normalizarIdentificacion(d.dominio);
  const chasis = normalizarIdentificacion(d.chasis);
  if (dominio === null && chasis === null) return null;
  const iguales = autos.filter((a) => (dominio !== null && a.dominio === dominio) || (chasis !== null && a.vin === chasis));
  return iguales.find((a) => a.cliente_id === clienteId) ?? iguales[0] ?? null;
}

/** Mismo cliente: "Este auto ya viajó con vos: …". Otro: "Ojo: esta patente ya está cargada en …". */
export function mensajeAutoCargado(a: AutoCargado, clienteId: string | undefined, porChasis = a.dominio === null): string {
  if (a.cliente_id === clienteId) return `Este auto ya viajó con vos: ${nombreAuto(a)}`;
  const auto = `${a.marca} ${a.modelo} de ${a.cliente}`;
  return porChasis ? `Ojo: este N.º de chasis ya está cargado en ${auto}` : `Ojo: esta patente ya está cargada en ${auto}`;
}

/** Para la constancia y su PDF: "patente AB 123 CD, N.º de chasis …123456" ("" si no hay nada). */
export function textoIdentificacionConstancia(dominio: string | null | undefined, chasis: string | null | undefined): string {
  return [dominio && `patente ${formatearPatente(dominio)}`, chasis && `N.º de chasis ${chasis}`].filter(Boolean).join(", ");
}
