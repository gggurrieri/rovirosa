import { Renovando } from "@/components/sesion/Renovando";

// Lo muestra lib/guardia.ts cuando el pase de la sesión venció: se renueva desde el celular.
export default function SesionVencida() {
  return <Renovando />;
}
