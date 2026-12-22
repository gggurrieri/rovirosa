// Formato argentino para mostrar plata y fechas.
// La plata viaja siempre en centavos enteros; se convierte a pesos solo acá, al mostrar.

export type Moneda = "ARS" | "USD";

export const ZONA_HORARIA = "America/Argentina/Buenos_Aires";

const SIMBOLO: Record<Moneda, string> = { ARS: "$", USD: "US$" };

const numeroSinDecimales = new Intl.NumberFormat("es-AR", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
  useGrouping: "always",
});

const numeroConDecimales = new Intl.NumberFormat("es-AR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  useGrouping: "always",
});

/** 125000000 → "$ 1.250.000"; 125000050 → "$ 1.250.000,50"; -5000000 → "-$ 50.000". */
export function formatearPlata(centavos: number, moneda: Moneda = "ARS"): string {
  if (!Number.isSafeInteger(centavos)) {
    throw new Error(`El monto debe ser un entero en centavos: ${centavos}`);
  }
  const absoluto = Math.abs(centavos);
  const formato = absoluto % 100 === 0 ? numeroSinDecimales : numeroConDecimales;
  const signo = centavos < 0 ? "-" : "";
  return `${signo}${SIMBOLO[moneda]} ${formato.format(absoluto / 100)}`;
}

const SOLO_FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;

const fechaArgentina = new Intl.DateTimeFormat("es-AR", {
  timeZone: ZONA_HORARIA,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

/**
 * "2026-11-23" → "23/11/2026".
 * Las columnas `date` se formatean tal cual (sin pasar por Date, que las leería
 * como medianoche UTC y en Argentina mostraría el día anterior).
 * Los timestamps se muestran en hora de Buenos Aires.
 */
export function formatearFecha(valor: string | Date): string {
  if (typeof valor === "string") {
    const partes = SOLO_FECHA.exec(valor);
    if (partes) return `${partes[3]}/${partes[2]}/${partes[1]}`;
  }
  const fecha = typeof valor === "string" ? new Date(valor) : valor;
  if (Number.isNaN(fecha.getTime())) {
    throw new Error(`Fecha inválida: ${String(valor)}`);
  }
  return fechaArgentina.format(fecha);
}

const fechaIsoArgentina = new Intl.DateTimeFormat("en-CA", {
  timeZone: ZONA_HORARIA,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Fecha de hoy en Argentina como "AAAA-MM-DD" (el servidor corre en UTC). */
export function hoyEnArgentina(ahora: Date = new Date()): string {
  return fechaIsoArgentina.format(ahora);
}

/** Suma (o resta) días a una fecha "AAAA-MM-DD" sin depender de la zona horaria. */
export function sumarDias(fechaIso: string, dias: number): string {
  const partes = SOLO_FECHA.exec(fechaIso);
  if (!partes) throw new Error(`Fecha inválida: ${fechaIso}`);
  const fecha = new Date(Date.UTC(+partes[1], +partes[2] - 1, +partes[3] + dias));
  return fecha.toISOString().slice(0, 10);
}

/** 13 dígitos enteros: el máximo en pesos que entra en centavos sin perder precisión. */
const MAXIMO_ENTEROS = 13;

/**
 * Formatea un monto mientras se escribe: "5000000" → "5.000.000", "1250,5" → "1.250,5".
 * Los puntos son siempre de miles (se rearman solos); la coma es la decimal, con dos como máximo.
 * Un punto recién tipeado al final, o un monto pegado como "1500.50", se toma como coma decimal:
 * así nadie carga cien veces más por escribir el decimal con punto. `anterior` es lo que había
 * antes del cambio, para distinguir tipear de borrar.
 */
export function formatearMontoEscrito(nuevo: string, anterior = ""): string {
  let texto = nuevo.replace(/[^\d.,]/g, "");
  if (!texto.includes(",") && nuevo.length > anterior.length) {
    if (texto.endsWith(".")) texto = `${texto.slice(0, -1)},`;
    else if (/^\d+\.\d{1,2}$/.test(texto)) texto = texto.replace(".", ",");
  }
  const coma = texto.indexOf(",");
  const conComa = coma !== -1;
  const entero = (conComa ? texto.slice(0, coma) : texto)
    .replace(/\D/g, "")
    .replace(/^0+(?=\d)/, "")
    .slice(0, MAXIMO_ENTEROS);
  const decimales = conComa ? texto.slice(coma + 1).replace(/\D/g, "").slice(0, 2) : "";
  if (entero === "" && !conComa) return "";
  const agrupado = (entero || "0").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return conComa ? `${agrupado},${decimales}` : agrupado;
}

/** Dónde dejar el cursor después de formatear: detrás del mismo dígito que tenía a la izquierda. */
export function cursorDespuesDeFormatear(crudo: string, cursor: number, formateado: string): number {
  if (cursor >= crudo.length) return formateado.length;
  const significativos = crudo.slice(0, cursor).replace(/[^\d,]/g, "").length;
  if (significativos === 0) return 0;
  let contados = 0;
  for (let i = 0; i < formateado.length; i++) {
    if (/[\d,]/.test(formateado[i]) && ++contados === significativos) return i + 1;
  }
  return formateado.length;
}

/**
 * Código del viaje para mostrar en toda la app, PDFs y mensajes: 12 → "V-0012"; con más de
 * 4 cifras no corta (10000 → "V-10000"). El número es propio de cada empresa (viajes.numero);
 * la base arma el mismo texto con codigo_viaje().
 */
export function codigoViaje(numero: number): string {
  return `V-${String(numero).padStart(4, "0")}`;
}
