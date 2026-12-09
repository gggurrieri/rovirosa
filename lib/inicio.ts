/** Textos del encabezado de Inicio (versión nueva): saludo según la hora y fecha larga, en Buenos Aires. */

const ZONA = "America/Argentina/Buenos_Aires";

export function horaEnArgentina(ahora: Date = new Date()): number {
  return Number(new Intl.DateTimeFormat("es-AR", { hour: "numeric", hourCycle: "h23", timeZone: ZONA }).format(ahora));
}

/** "Buen día" hasta las 12:59, "Buenas tardes" hasta las 19:59, después "Buenas noches". */
export function saludo(hora: number): string {
  if (hora >= 5 && hora < 13) return "Buen día";
  if (hora >= 13 && hora < 20) return "Buenas tardes";
  return "Buenas noches";
}

/** Solo el nombre de pila: "Rodrigo Pérez" → "Rodrigo". Sin nombre, nada. */
export function nombreDePila(nombre: string | null | undefined): string {
  return (nombre ?? "").trim().split(/\s+/)[0] ?? "";
}

/** "AAAA-MM-DD" → "Miércoles 9 de diciembre". */
export function fechaLarga(iso: string): string {
  const texto = new Intl.DateTimeFormat("es-AR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })
    .format(new Date(`${iso}T12:00:00Z`))
    .replace(",", "");
  return texto[0].toUpperCase() + texto.slice(1);
}
