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
export const AYUDA_PATENTE = "Sin patente (0 km): cargá el N.º de chasis.";
/** Desde 1981 el N.º de chasis tiene 17 caracteres; los autos de colección pueden tener menos: solo avisa. */
export const CHASIS_MODERNO = 17;
export const AVISO_CHASIS = "Los autos desde 1981 tienen 17 letras y números. Revisá que no falte ninguno.";
export const DESPUES = "Lo completo después";
export const DETALLE_DESPUES = "Va a quedar marcado hasta que lo cargues. Sin eso no se puede entregar.";
/** Al chofer, si el chasis que cargó ya está en otro auto (sin decir de quién). */
export const REPETIDO_CHOFER =
  "Ojo: este N.º de chasis ya está cargado en otro auto. Si lo copiaste bien de la plaquita, está bien así: la oficina lo revisa.";

/** Un auto está identificado si tiene patente o N.º de chasis. */
export function estaIdentificado(a: { dominio?: string | null; chasis?: string | null }): boolean {
  return Boolean(a.dominio || a.chasis);
}

/** Estados de viaje en los que un auto sin identificar cuenta como pendiente (igual que autos_sin_identificar). */
export const ESTADOS_PENDIENTES = ["programado", "reprogramado", "en_retiro", "en_viaje"] as const;

/**
 * Auto pendiente de identificar (la misma regla que autos_sin_identificar en la base): sin patente
 * ni chasis, no cancelado, sin entregar y en un viaje que todavía no terminó. Los autos ya
 * entregados sin datos no cuentan.
 */
export function pendienteDeIdentificar(
  a: { dominio?: string | null; chasis?: string | null; cancelado: boolean; fecha_entrega: string | null },
  estadoViaje: string,
): boolean {
  return !estaIdentificado(a) && !a.cancelado && a.fecha_entrega === null && (ESTADOS_PENDIENTES as readonly string[]).includes(estadoViaje);
}

/** "1 auto sin patente ni chasis" / "3 autos sin patente ni chasis". */
export function textoSinIdentificar(n: number): string {
  return `${n} ${n === 1 ? "auto" : "autos"} sin patente ni chasis`;
}

/** Después de guardar un viaje: «1 auto quedó sin patente ni chasis: cargalo antes de entregarlo.» */
export function avisoQuedaronSinIdentificar(n: number): string {
  return n === 1
    ? "1 auto quedó sin patente ni chasis: cargalo antes de entregarlo."
    : `${n} autos quedaron sin patente ni chasis: cargalos antes de entregarlos.`;
}

/** Debajo de «Entregar con firma»: «2 autos sin patente ni chasis: te lo vamos a pedir al entregar.» */
export function avisoAlEntregar(n: number): string {
  return `${textoSinIdentificar(n)}: te lo vamos a pedir al entregar.`;
}

/** Error del formulario cuando un auto no tiene patente ni chasis ni «Lo completo después». */
export function mensajeFaltaIdentificacion(n: number): string {
  return `Auto ${n}: cargá la patente o el N.º de chasis, o marcá «${DESPUES}».`;
}

/** Aviso suave (no bloquea) si el chasis no tiene 17 caracteres. null si está vacío o tiene 17. */
export function avisoChasis(chasis: string | null | undefined): string | null {
  const n = normalizarIdentificacion(chasis);
  return n === null || n.length === CHASIS_MODERNO ? null : AVISO_CHASIS;
}

/** Para leerlo contra la plaquita: 17 caracteres en grupos de 3, 6 y 8 ("8AJ BA3CD5 K1234567"); otro largo, tal cual. */
export function agruparChasis(chasis: string): string {
  if (chasis.startsWith("…")) return chasis;
  const n = normalizarIdentificacion(chasis) ?? "";
  return n.length === CHASIS_MODERNO ? `${n.slice(0, 3)} ${n.slice(3, 9)} ${n.slice(9)}` : chasis;
}

/** El chasis que ve el chofer viene enmascarado («…234567»): el link se puede reenviar. */
export const esChasisEnmascarado = (chasis: string | null | undefined): boolean => Boolean(chasis?.startsWith("…"));

/** «La oficina ya había cargado el N.º de chasis …234567. Quedó ese.» (o la patente). */
export function mensajeYaCargado(r: { dominio: string | null; chasis: string | null; ya_cargado_chasis?: boolean; ya_cargado_patente?: boolean }): string {
  if (r.ya_cargado_chasis && r.chasis) return `La oficina ya había cargado el N.º de chasis ${r.chasis}. Quedó ese.`;
  if (r.dominio) return `La oficina ya había cargado la patente ${formatearPatente(r.dominio)}. Quedó esa.`;
  return "La oficina ya lo había cargado. Quedó ese.";
}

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

/** Debajo del chasis ya cargado, para el chofer (ve solo el final) y en la app (lo ve completo). */
export const CHEQUEAR_CHASIS_ENMASCARADO = "Chequeá que termine igual que la plaquita del auto. ¿No coincide? Avisale a la oficina.";
export const CHEQUEAR_CHASIS = "Chequeá que coincida con la plaquita del auto. ¿No coincide? Avisale a la oficina.";
export const AYUDA_CHASIS_RUTA = "Lo encontrás en el parabrisas, abajo a la izquierda, o en el marco de la puerta del conductor. Son 17 letras y números.";
export const SIN_CARGAR_EN_RETIRO = "Si no lo cargás ahora, te lo vamos a pedir en la entrega.";

/** Encima del botón de la entrega con firma, si un auto elegido no tiene patente ni chasis. */
export function bloqueoSinIdentificar(vehiculo: string | null): string {
  return `Falta el N.º de chasis de ${vehiculo ?? "un auto"}. Cargalo arriba o destildalo para entregar los otros.`;
}

export type IdentificacionACargar = { item: string; dominio: string | null; chasis: string | null };

/**
 * Lo que escribió quien entrega (link del chofer o app), validado: solo de los autos elegidos,
 * sin los vacíos y con las mismas reglas que la base. Sirve en el navegador y en el servidor.
 */
export function limpiarIdentificaciones(
  entrada: unknown,
  items: string[],
): { ok: true; lista: IdentificacionACargar[] } | { ok: false; error: string } {
  if (entrada === null || entrada === undefined) return { ok: true, lista: [] };
  if (typeof entrada !== "object" || Array.isArray(entrada)) return { ok: false, error: "Revisá la patente y el N.º de chasis." };
  const lista: IdentificacionACargar[] = [];
  for (const item of items.slice(0, 50)) {
    const v = (entrada as Record<string, unknown>)[item];
    if (!v || typeof v !== "object") continue;
    const { dominio, chasis } = v as Record<string, unknown>;
    const id = validarIdentificacion({ dominio: String(dominio ?? "").slice(0, 40), chasis: String(chasis ?? "").slice(0, 60) });
    if (!id.ok) return id;
    if (id.dominio !== null || id.chasis !== null) lista.push({ item, dominio: id.dominio, chasis: id.chasis });
  }
  return { ok: true, lista };
}

/**
 * Al entregar desde la app: el auto ya tenía patente o chasis (lo cargaron mientras tanto, o es un
 * reintento). No se pisa nada; si lo escrito no coincide con lo que quedó, se avisa. null si coincide.
 */
export function mensajeYaEstaba(
  actual: { dominio: string | null; chasis: string | null },
  escrito: { dominio: string | null; chasis: string | null },
): string | null {
  const chasisDistinto = escrito.chasis !== null && escrito.chasis !== actual.chasis;
  const patenteDistinta = escrito.dominio !== null && escrito.dominio !== actual.dominio;
  if (!chasisDistinto && !patenteDistinta) return null;
  const quedo = [actual.dominio && `la patente ${formatearPatente(actual.dominio)}`, actual.chasis && `el N.º de chasis ${actual.chasis}`]
    .filter(Boolean)
    .join(" y ");
  return `Este auto ya tenía ${quedo}. Quedó así; si está mal, corregilo desde el viaje.`;
}
