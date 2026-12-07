import { IrADesbloquear } from "@/components/sesion/IrADesbloquear";

// Lo muestra lib/guardia.ts cuando la app está bloqueada por inactividad (no manda el contenido).
export default function AppBloqueada() {
  return <IrADesbloquear />;
}
