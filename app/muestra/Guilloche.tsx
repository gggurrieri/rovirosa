// Guilloche: la trama de líneas finas de los billetes, calculada (no es una imagen).
// Cada línea suma dos ondas con fase corrida; juntas forman la banda trenzada.

const ANCHO = 600;
const ALTO = 180;
const LINEAS = 18;
const PASO = 6;

function linea(k: number): string {
  const fase = (k / LINEAS) * Math.PI * 2;
  const puntos: string[] = [];
  for (let x = 0; x <= ANCHO; x += PASO) {
    const t = x / ANCHO;
    const y =
      ALTO / 2 +
      Math.sin(t * Math.PI * 6 + fase) * 34 +
      Math.sin(t * Math.PI * 14 - fase * 2) * 12 * Math.cos(t * Math.PI * 2 + fase);
    puntos.push(`${x === 0 ? "M" : "L"}${x} ${y.toFixed(1)}`);
  }
  return puntos.join("");
}

const TRAMA = Array.from({ length: LINEAS }, (_, k) => linea(k));

export function Guilloche({ className = "" }: { className?: string }) {
  return (
    <svg viewBox={`0 0 ${ANCHO} ${ALTO}`} preserveAspectRatio="none" aria-hidden="true" className={className}>
      <g fill="none" stroke="currentColor" strokeWidth={0.6}>
        {TRAMA.map((d, i) => (
          <path key={i} d={d} />
        ))}
      </g>
    </svg>
  );
}
