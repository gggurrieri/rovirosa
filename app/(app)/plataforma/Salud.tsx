import { Aviso, Chip, Tarjeta, type TonoChip } from "@/components/ui";
import { ZONA_HORARIA } from "@/lib/formato";
import { type EstadoSalud, type FilaFlujo, duracion, formatearMs, resumirSalud, type SaludCruda } from "@/lib/salud";

const ESTADO: Record<EstadoSalud, { tono: TonoChip; acento: "peligro" | "advertencia" | "exito" }> = {
  caida: { tono: "peligro", acento: "peligro" },
  atencion: { tono: "advertencia", acento: "advertencia" },
  bien: { tono: "exito", acento: "exito" },
};

const FLUJO: Record<FilaFlujo["estado"], { tono: TonoChip; texto: string }> = {
  falla: { tono: "peligro", texto: "Falla" },
  lento: { tono: "advertencia", texto: "Lento" },
  bien: { tono: "exito", texto: "Bien" },
  sin_datos: { tono: "neutro", texto: "Sin uso" },
};

const fechaHora = (iso: string) =>
  new Intl.DateTimeFormat("es-AR", { timeZone: ZONA_HORARIA, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));

/**
 * ¿La plataforma anda? Chequeo automático cada 10 minutos (desde la base), flujos clave medidos
 * en el servidor y las consultas más lentas. Los mismos problemas llegan por Telegram.
 */
export function Salud({ s }: { s: SaludCruda }) {
  const r = resumirSalud(s);
  const e = ESTADO[r.estado];
  return (
    <section aria-label="Salud de la plataforma" className="flex flex-col gap-3">
      <Tarjeta relleno="amplio" acento={e.acento}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Salud de la plataforma</h2>
          <Chip tono={e.tono}>{r.titulo}</Chip>
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-3 tabular-nums sm:grid-cols-3">
          <div>
            <dt className="text-sm text-tinta-2">Funcionó (24 h)</dt>
            <dd className="text-xl font-bold">{r.disponibilidad === null ? "—" : `${r.disponibilidad.toLocaleString("es-AR")} %`}</dd>
          </div>
          <div>
            <dt className="text-sm text-tinta-2">Respuesta típica</dt>
            <dd className="text-xl font-bold">{formatearMs(r.msTipico)}</dd>
          </div>
          <div className="col-span-2 sm:col-span-1">
            <dt className="text-sm text-tinta-2">Último chequeo</dt>
            <dd className="text-xl font-bold">{s.ultimo_chequeo ? fechaHora(s.ultimo_chequeo) : "—"}</dd>
          </div>
        </dl>
        <p className="mt-2 text-sm text-tinta-3">
          La base visita la app cada 10 minutos. Si algo se cae o anda lento, llega un aviso por Telegram (y otro cuando se resuelve).
        </p>
      </Tarjeta>

      {(s.abiertas.length > 0 || r.avisos.length > 0) && (
        <div className="flex flex-col gap-2" aria-label="Problemas ahora">
          {s.abiertas.map((a) => (
            <Aviso key={a.clave} tono={a.gravedad === "grave" ? "error" : "advertencia"}>
              {a.texto.replace(/^\S+ /, "")} · desde hace {duracion(a.desde, s.ahora)}
            </Aviso>
          ))}
          {r.avisos.map((t) => (
            <Aviso key={t} tono="advertencia">
              {t}
            </Aviso>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:items-start">
        <Tarjeta relleno="amplio">
          <h3 className="text-lg font-semibold">Flujos clave (7 días)</h3>
          <p className="text-sm text-tinta-3">Cuánto tardan 3 de cada 4 veces y cuántas fallan. Los rechazos de negocio (por ejemplo, cobrar de más) no son fallas.</p>
          {r.flujos.length === 0 ? (
            <p className="mt-3 text-base text-tinta-2">Todavía nadie usó los flujos medidos.</p>
          ) : (
            <ul className="mt-3 flex flex-col divide-y divide-borde">
              {r.flujos.map((f) => (
                <li key={f.flujo} className="flex flex-col gap-1 py-2 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-base font-semibold">{f.nombre}</p>
                    <Chip tono={FLUJO[f.estado].tono}>{FLUJO[f.estado].texto}</Chip>
                  </div>
                  <p className="text-sm text-tinta-2 tabular-nums">
                    {f.intentos} {f.intentos === 1 ? "vez" : "veces"} · tarda {formatearMs(f.p75Ms)} (lo normal: menos de {formatearMs(f.umbralMs)})
                    {f.errores > 0 && ` · ${f.errores} con falla (${f.porcentajeError} %)`}
                    {f.rechazados > 0 && ` · ${f.rechazados} ${f.rechazados === 1 ? "rechazo" : "rechazos"}`}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Tarjeta>

        <Tarjeta relleno="amplio">
          <h3 className="text-lg font-semibold">Últimos problemas (7 días)</h3>
          {s.recientes.length === 0 ? (
            <p className="mt-2 text-base text-tinta-2">Ninguno.</p>
          ) : (
            <ul className="mt-2 flex flex-col divide-y divide-borde">
              {s.recientes.map((a) => (
                <li key={`${a.desde}-${a.texto}`} className="py-2 text-sm first:pt-0 last:pb-0">
                  <p className="text-base">{a.texto.replace(/^\S+ /, "")}</p>
                  <p className="text-tinta-2 tabular-nums">
                    {fechaHora(a.desde)} · {a.resuelta_en ? `duró ${duracion(a.desde, a.resuelta_en)}` : "sigue abierto"}
                  </p>
                </li>
              ))}
            </ul>
          )}
          {s.lentas.length > 0 && (
            <details className="mt-4">
              <summary className="cursor-pointer text-base font-semibold text-primario">Consultas más lentas de la base</summary>
              <ol className="mt-2 flex flex-col gap-2">
                {s.lentas.map((l) => (
                  <li key={l.consulta} className="min-w-0 text-sm">
                    <p className="tabular-nums text-tinta-2">
                      {formatearMs(l.promedio_ms)} en promedio · {l.veces.toLocaleString("es-AR")} veces
                    </p>
                    <code className="block overflow-hidden text-xs break-all text-tinta-3">{l.consulta}</code>
                  </li>
                ))}
              </ol>
            </details>
          )}
        </Tarjeta>
      </div>
    </section>
  );
}
