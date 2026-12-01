import { Esqueleto } from "@/components/ui";

/**
 * Mientras el servidor arma la pantalla: el cambio se ve apenas tocás y los datos llegan después.
 * Cada carpeta con pantallas tiene su loading.tsx (reexporta este): así también las pantallas
 * internas (Registrar pago, Nuevo viaje, el detalle de un viaje) responden al toque y se pueden
 * precargar cuando el botón aparece en pantalla.
 */
export default function Cargando() {
  return (
    <div data-cargando-pantalla>
      <Esqueleto />
    </div>
  );
}
