/**
 * Prototipo del asistente: tolera faltas de ortografía y de tipeo ("chofores", "bariloche" sin
 * mayúscula, "mañna"). Cambia cada palabra por la más parecida del vocabulario que entienden las
 * reglas, solo si está a un error de distancia (dos en palabras largas). La versión real lo hará
 * el modelo; esto sirve para que el prototipo aguante lo que escribe el dueño apurado.
 */

/** Palabras que usan las reglas y el intérprete de órdenes (ya normalizadas: sin tildes). */
const VOCABULARIO = [
  // Personas y unidades
  "chofer", "choferes", "juan", "cliente", "clientes", "perez", "hermanos", "mosquito", "amarok",
  "camioneta", "camion", "camiones", "carro", "unidad",
  // Plata
  "pagar", "pagarle", "pagaron", "pagos", "pago", "liquidar", "liquidacion", "sueldo", "debo",
  "debe", "deben", "deuda", "adeuda", "vencido", "vencidos", "saldo", "cobrar", "cobre", "cobros",
  "cobramos", "cobraste", "falta", "plata", "ganancia", "gane", "ganamos", "resultado", "facture",
  "facturacion", "margen", "gaste", "gastos", "gasto",
  // Gastos y unidades
  "combustible", "gasoil", "diesel", "nafta", "litros", "service", "mantenimiento", "seguro",
  "cubiertas", "aceite", "vence", "vencimiento",
  // Agenda
  "viaje", "viajes", "sale", "salen", "semana", "libre", "libres", "ocupado", "ocupada",
  "ocupados", "ocupadas", "retira", "retiro", "ultima", "ultimo", "bloquea", "bloquear",
  "bloqueame", "agenda", "agendar", "agendame", "reserva", "reservar", "reservame", "programa",
  "programar", "anota", "anotar", "anotame", "guarda", "guardar", "guardame", "carga", "cargar",
  "cargame", "crea", "crear", "arma", "armar", "armame", "agrega", "agregar", "agregame", "haceme",
  "necesito", "quiero", "nuevo",
  // Fechas
  "hoy", "manana", "pasado", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado",
  "domingo", "enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto",
  "septiembre", "octubre", "noviembre", "diciembre",
  // Destinos
  "bariloche", "salta", "jujuy", "tucuman", "mendoza", "neuquen", "cordoba", "rosario", "plata",
  "montevideo", "santiago",
  // Preguntas (para que no se confundan con órdenes)
  "cuanto", "cuanta", "cuantos", "cuantas", "cuando", "quien", "quienes", "donde", "cual", "cuales",
];

/** Palabras comunes que se parecen a una del vocabulario pero no son un error ("pasa" no es "pago"). */
const COMUNES = new Set([
  "que", "para", "como", "esta", "este", "estos", "estas", "tengo", "tiene", "tienen", "hay", "dia",
  "dias", "todo", "todos", "todas", "cada", "casa", "cosa", "vale", "salio", "paso", "pasa", "puede",
  "debes", "debemos", "deberia", "cuenta", "cuentas", "camino", "caro", "cara", "plazo", "llega",
  "llegan", "vuelve", "vuelven", "mes", "semanas", "ano", "anos", "auto", "autos", "dame", "decime",
  "mostrame", "pasame", "hace", "hacer", "pone", "poner", "mete", "meter", "suma", "sumar", "con",
  "los", "las", "del", "una", "uno", "dos", "tres", "mejor", "mismo", "misma", "otro", "otra",
  "cobra", "cobran", "pague", "pagas", "pagan", "pagaste", "pagamos", "pagado", "pagada", "gana",
  "ganas", "gasta", "gastas", "sali", "salgo", "salimos", "salir", "carta", "parto", "parte",
]);

const CONOCIDAS = new Set([...VOCABULARIO, ...COMUNES]);

/** Distancia de edición con transposición ("chofre" → "chofer" es un solo error). */
function distancia(a: string, b: string, tope: number): number {
  if (Math.abs(a.length - b.length) > tope) return tope + 1;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const costo = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + costo);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

function corregirPalabra(palabra: string): string {
  if (palabra.length < 4 || /\d/.test(palabra) || CONOCIDAS.has(palabra)) return palabra;
  const tope = palabra.length >= 8 ? 2 : 1;
  let mejor = palabra;
  let menor = tope + 1;
  for (const candidata of VOCABULARIO) {
    const d = distancia(palabra, candidata, tope);
    if (d < menor) {
      mejor = candidata;
      menor = d;
    }
  }
  return mejor;
}

/** Abreviaturas de chat: "q" → "que", "xq" → "porque". */
const ABREVIATURAS: Record<string, string> = { q: "que", k: "que", xq: "porque", pq: "porque", d: "de", x: "por", cdo: "cuando", cto: "cuanto", tmb: "tambien" };

/** Corrige un texto ya normalizado (minúsculas, sin tildes ni signos). */
export function corregir(texto: string): string {
  return texto
    .split(" ")
    .map((p) => ABREVIATURAS[p] ?? corregirPalabra(p))
    .join(" ");
}
