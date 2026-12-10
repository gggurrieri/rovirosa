import { formatearPlata, type Moneda } from "@/lib/formato";
import type { Montos as TipoMontos } from "@/lib/tablero";

const ORDEN: Moneda[] = ["ARS", "USD"];

// El "$" y el número no se separan en dos renglones: espacio que no corta (solo al mostrar).
const sinCorte = (texto: string) => texto.replace(" ", "\u00a0");

/**
 * Muestra un monto por moneda, uno debajo del otro. Sin montos, muestra $ 0.
 * `enLinea`: en el mismo renglón que el texto de al lado ("Vencido: $ 3.200.000"), separados por " · ".
 */
export function Montos({ montos, enLinea = false }: { montos: TipoMontos; enLinea?: boolean }) {
  const presentes = ORDEN.filter((m) => montos[m] !== undefined);
  if (presentes.length === 0) return <span>{sinCorte(formatearPlata(0))}</span>;
  return (
    <>
      {presentes.map((moneda, i) => (
        <span key={moneda} className={enLinea ? undefined : "block"}>
          {enLinea && i > 0 && " · "}
          {sinCorte(formatearPlata(montos[moneda]!, moneda))}
        </span>
      ))}
    </>
  );
}
