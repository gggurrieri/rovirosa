import { fotosDelViaje, type FotoVista, type RegistroAuto } from "@/lib/datos-fotos";
import { formatearFecha } from "@/lib/formato";
import { type Angulo, horaArgentina, linkMapa, type Momento, NOMBRE_ANGULO, ordenarFotos, PRECISION_APROXIMADA_M, textoUbicacion } from "@/lib/fotos";

const ANGULOS: Angulo[] = ["frente", "lateral_izq", "trasera", "lateral_der", "tablero"];

/**
 * Cómo estaba cada auto al retirarlo y al entregarlo: fotos lado a lado por ángulo, daños con su
 * nota, hora y ubicación (link a Google Maps). Solo aparece si el chofer usó el link con fotos.
 */
export async function FotosViaje({ viajeId, autos }: { viajeId: string; autos: { item_id: string; nombre: string; cliente: string }[] }) {
  const { registros, fotos } = await fotosDelViaje(viajeId);
  if (registros.length === 0) return null;
  const conDatos = autos.filter((a) => registros.some((r) => r.item_id === a.item_id));

  return (
    <section aria-label="Fotos de retiro y entrega" className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">Fotos de retiro y entrega</h2>
      <ul className="flex flex-col gap-3">
        {conDatos.map((a) => {
          const retiro = registros.find((r) => r.item_id === a.item_id && r.momento === "retiro");
          const entrega = registros.findLast((r) => r.item_id === a.item_id && r.momento === "entrega");
          const de = (m: Momento) => fotos.filter((f) => f.item_id === a.item_id && f.momento === m);
          const angulos = ANGULOS.filter((x) => de("retiro").some((f) => f.angulo === x) || de("entrega").some((f) => f.angulo === x));
          const danos = ordenarFotos([...de("retiro"), ...de("entrega")].filter((f) => f.angulo === "dano"));
          return (
            <li key={a.item_id} className="rounded-tarjeta bg-superficie p-4 shadow-tarjeta">
              <p className="text-base font-semibold break-words">
                {a.nombre} <span className="text-sm font-normal text-tinta-3">· {a.cliente}</span>
              </p>
              <div className="mt-2 grid grid-cols-2 gap-3">
                <Momento titulo="Retiro" r={retiro} />
                <Momento titulo="Entrega" r={entrega} />
              </div>
              {angulos.length > 0 && (
                <table className="mt-3 w-full max-w-2xl table-fixed border-separate border-spacing-x-3 border-spacing-y-2 text-sm">
                  <caption className="sr-only">Fotos de {a.nombre}: retiro y entrega por ángulo</caption>
                  <thead className="sr-only">
                    <tr>
                      <th scope="col">Retiro</th>
                      <th scope="col">Entrega</th>
                    </tr>
                  </thead>
                  <tbody>
                    {angulos.map((x) => (
                      <tr key={x}>
                        <td className="align-top">
                          <Miniatura f={de("retiro").find((f) => f.angulo === x)} angulo={x} momento="retiro" />
                        </td>
                        <td className="align-top">
                          <Miniatura f={de("entrega").findLast((f) => f.angulo === x)} angulo={x} momento="entrega" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {danos.length > 0 && (
                <div className="mt-2">
                  <p className="text-sm font-semibold text-tinta-2">Daños anotados</p>
                  <ul className="mt-1 grid max-w-2xl grid-cols-2 gap-3 lg:grid-cols-4">
                    {danos.map((f) => (
                      <li key={f.id}>
                        <Miniatura f={f} angulo="dano" momento={f.momento} />
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Momento({ titulo, r }: { titulo: string; r: RegistroAuto | undefined }) {
  if (!r) {
    return (
      <div className="text-sm text-tinta-3">
        <p className="font-semibold text-tinta-2">{titulo}</p>
        <p>{titulo === "Retiro" ? "Sin fotos de retiro" : "Todavía no se entregó con fotos"}</p>
      </div>
    );
  }
  const aproximada = r.precision_m != null && r.precision_m > PRECISION_APROXIMADA_M;
  return (
    <div className="text-sm">
      <p className="font-semibold text-tinta-2">{titulo}</p>
      <p className="tabular-nums">
        {formatearFecha(new Date(r.registrado_en))} · {horaArgentina(r.registrado_en)} hs
      </p>
      {r.lat != null && r.lng != null ? (
        <a href={linkMapa(r.lat, r.lng)} target="_blank" rel="noopener noreferrer" className={`inline-flex min-h-toque items-center font-medium ${aproximada ? "text-advertencia-fuerte" : "text-primario"}`}>
          📍 {textoUbicacion(r)}
        </a>
      ) : (
        <p className="text-tinta-3">Sin ubicación (no dio permiso)</p>
      )}
    </div>
  );
}

function Miniatura({ f, angulo, momento }: { f: FotoVista | undefined; angulo: Angulo; momento: Momento }) {
  const titulo = `${NOMBRE_ANGULO[angulo]} · ${momento === "retiro" ? "retiro" : "entrega"}`;
  if (!f) {
    return (
      <div className="flex aspect-[4/3] items-center justify-center rounded-control bg-fondo text-center text-sm text-tinta-3">
        Sin foto de {NOMBRE_ANGULO[angulo].toLowerCase()}
      </div>
    );
  }
  return (
    <figure className="flex flex-col gap-1">
      {f.url ? (
        <a href={f.url} target="_blank" rel="noopener noreferrer" aria-label={`Ver foto: ${titulo}`} className="block overflow-hidden rounded-control bg-fondo">
          {/* eslint-disable-next-line @next/next/no-img-element -- link firmado de Storage que vence: no pasa por el optimizador */}
          <img src={f.url} alt={titulo} loading="lazy" className="aspect-[4/3] w-full object-cover" />
        </a>
      ) : (
        <div className="flex aspect-[4/3] items-center justify-center rounded-control bg-fondo text-sm text-tinta-3">No se pudo abrir</div>
      )}
      <figcaption className="text-sm leading-tight text-tinta-2">
        {titulo}
        {f.nota && `: ${f.nota}`}
      </figcaption>
    </figure>
  );
}
