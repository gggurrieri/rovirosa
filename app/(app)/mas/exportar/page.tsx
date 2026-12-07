import { exigirApp } from "@/lib/guardia";
import type { Metadata } from "next";
import { Aviso, claseBoton, LinkVolver, Tarjeta } from "@/components/ui";
import { obtenerSesion } from "@/lib/datos";

export const metadata: Metadata = { title: "Exportar todos los datos · TrakRoad" };

const ERRORES: Record<string, string> = {
  permiso: "Solo el dueño puede exportar los datos de la empresa.",
  muchas: "Exportaste muchas veces seguidas. Probá de nuevo en un rato.",
  fallo: "No se pudo armar el archivo. Revisá la conexión y probá de nuevo.",
};

/** Tus datos son tuyos: un toque y te llevás todo en planillas de Excel. */
export default async function Exportar({ searchParams }: PageProps<"/mas/exportar">) {
  await exigirApp();
  const { perfil } = await obtenerSesion();
  const { error } = await searchParams;
  const mensaje = typeof error === "string" ? ERRORES[error] : undefined;

  return (
    <div className="flex flex-col gap-5 lg:max-w-2xl">
      <LinkVolver href="/mas">Más</LinkVolver>
      <div>
        <h1 className="text-2xl font-bold">Exportar todos los datos</h1>
        <p className="mt-1 text-base text-tinta-2">
          Tus datos son tuyos. Bajá un archivo .zip con una planilla por tema: viajes, autos, clientes, pagos, recordatorios, constancias,
          configuración e historial de cambios. Se abren con Excel o Google Sheets.
        </p>
      </div>

      {mensaje && <Aviso tono="error">{mensaje}</Aviso>}

      {perfil?.rol === "dueno" ? (
        <Tarjeta>
          <form method="post" action="/mas/exportar/descargar" className="flex flex-col gap-3">
            <button type="submit" className={claseBoton({ tamano: "accion", ancho: true })}>
              ⬇️ Bajar todos los datos (.zip)
            </button>
            <p className="text-sm text-tinta-3">
              Tiene datos personales (DNI de quienes recibieron autos, teléfonos y emails de clientes): guardalo en un lugar seguro y no lo reenvíes. No incluye las imágenes de las firmas ni los
              comprobantes (se bajan de a uno desde la app). Puede tardar unos segundos. Cada exportación queda en el historial.
            </p>
          </form>
        </Tarjeta>
      ) : (
        <Aviso tono="info">La exportación de todos los datos la hace el dueño de la empresa.</Aviso>
      )}
    </div>
  );
}
