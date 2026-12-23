import Link from "next/link";
import { codigoViaje } from "@/lib/formato";
import { diaTitulo, MOTIVO_DESTINO, type SalidaVistaCliente, textoElClienteVe } from "@/lib/salidas";

/**
 * «Salidas que ven tus clientes» (Configuración → Empresa, con la función prendida): las que se
 * publican ahora con lo que ve el cliente, y las que quedaron afuera porque el destino no parece una
 * ciudad (con lo cargado, para corregirlo). Todo lo arma la base (salidas_vista_cliente).
 */
export function SalidasQueVen({ salidas, horizonte, hoy }: { salidas: SalidaVistaCliente[] | null; horizonte: number; hoy: string }) {
  const publicadas = (salidas ?? []).filter((s) => s.motivo === null);
  const afuera = (salidas ?? []).filter((s) => s.motivo === "destino");
  return (
    <section aria-labelledby="titulo-salidas-ven" className="flex flex-col gap-3 rounded-tarjeta bg-superficie px-4 py-4 shadow-tarjeta">
      <div>
        <h2 id="titulo-salidas-ven" className="text-lg font-semibold">
          Salidas que ven tus clientes
        </h2>
        <p className="text-sm text-tinta-3">En su link de seguimiento, las de los próximos {horizonte} días con lugar. Nunca la unidad, el chofer ni direcciones.</p>
      </div>
      {salidas === null ? (
        <p className="text-base text-tinta-2">No pudimos cargar las salidas. Probá de nuevo.</p>
      ) : publicadas.length === 0 ? (
        <p className="text-base text-tinta-2">Ahora no se muestra ninguna salida.</p>
      ) : (
        <ul className="divide-y divide-borde-suave" aria-label="Se muestran">
          {publicadas.map((s) => (
            <li key={s.viaje_id}>
              <Link href={`/viajes/${s.viaje_id}#lugares`} className="flex min-h-toque flex-col justify-center py-2">
                <span className="text-base font-medium break-words">
                  {diaTitulo(s.salida, hoy)}
                  {s.numero !== null && <span className="font-normal text-primario"> · {codigoViaje(s.numero)}</span>}
                </span>
                <span className="text-sm break-words text-tinta-2">{textoElClienteVe(s, hoy)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {afuera.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="text-base font-semibold text-advertencia-fuerte">Quedaron afuera por el destino ({afuera.length})</h3>
          <p className="text-sm text-tinta-3">{MOTIVO_DESTINO}</p>
          <ul className="divide-y divide-borde-suave" aria-label="Quedaron afuera">
            {afuera.map((s) => (
              <li key={s.viaje_id}>
                <Link href={`/viajes/${s.viaje_id}/editar`} className="flex min-h-toque flex-col justify-center py-2">
                  <span className="text-base font-medium break-words">
                    {diaTitulo(s.salida, hoy)}
                    {s.numero !== null && <span className="font-normal text-primario"> · {codigoViaje(s.numero)}</span>}
                  </span>
                  <span className="text-sm break-words text-tinta-2">Destino cargado: «{s.destino_cargado}» · Editar</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
