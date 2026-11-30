// Piezas compartidas por las pantallas de Configuración (hoy, atajos al sistema de diseño).
import { Aviso as AvisoUI, Boton, Chip, EncabezadoPagina, ErrorFormulario, estiloCampo } from "@/components/ui";

export const campo = estiloCampo;

export function Encabezado({ volver, titulo, accion }: { volver: { href: string; texto: string }; titulo: string; accion?: React.ReactNode }) {
  return <EncabezadoPagina volver={volver} titulo={titulo} acciones={accion} />;
}

export function BotonNuevo({ href, children }: { href: string; children: React.ReactNode }) {
  return <Boton href={href}>{children}</Boton>;
}

export function Aviso({ children }: { children: React.ReactNode }) {
  return <AvisoUI>{children}</AvisoUI>;
}

export function ErrorForm({ error }: { error: string | null }) {
  return <ErrorFormulario error={error} />;
}

export function Inactivo({ texto = "Desactivada" }: { texto?: string }) {
  return <Chip>{texto}</Chip>;
}
