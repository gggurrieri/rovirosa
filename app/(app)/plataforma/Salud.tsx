import { Aviso, Chip, Tarjeta, type TonoChip } from "@/components/ui";
import { ZONA_HORARIA } from "@/lib/formato";
import { type EstadoSalud, type EstadoTelegram, type FilaFlujo, duracion, formatearMs, porcentajeUso, resumirSalud, type SaludCruda } from "@/lib/salud";
import { probarTelegram } from "./acciones";
import { FormularioAccion } from "./FormularioAccion";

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

const TELEGRAM: Record<EstadoTelegram, { tono: TonoChip; texto: string }> = {
  llego: { tono: "exito", texto: "Llegó" },
  esperando: { tono: "neutro", texto: "Enviado" },
  no_llego: { tono: "peligro", texto: "No llegó" },
  no_salio: { tono: "peligro", texto: "No salió" },
};

/** Una barra de uso: cuánto de lo que permite el plan. */
function Uso({ nombre, usado, limite }: { nombre: string; usado: number; limite: number }) {
  const { porcentaje, alerta } = porcentajeUso(usado, limite);
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 tabular-nums">
        <p className="text-base font-semibold">{nombre}</p>
        <p className="text-sm text-tinta-2">
          {usado.toLocaleString("es-AR")} de {limite.toLocaleString("es-AR")} MB · {porcentaje} %
        </p>
      </div>
      <div
        role="meter"
        aria-label={`${nombre}: ${porcentaje} % usado`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={porcentaje}
        className="h-2.5 overflow-hidden rounded-full bg-borde"
      >
        <div className={`h-full rounded-full ${alerta ? "bg-advertencia" : "bg-primario"}`} style={{ width: `${Math.max(porcentaje, 1)}%` }} />
      </div>
    </div>
  );
}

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
              {a.texto.replace(/^\S+ /, "")}
              {a.empresa ? ` (${a.empresa})` : ""} · desde hace {duracion(a.desde, s.ahora)}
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
        {s.uso && (
          <Tarjeta relleno="amplio">
            <section aria-label="Uso del plan" className="flex flex-col gap-3">
              <div>
                <h3 className="text-lg font-semibold">Uso del plan</h3>
                <p className="text-sm text-tinta-3">El plan gratis de Supabase tiene un tope. Desde el 80 % llega un aviso por Telegram.</p>
              </div>
              <Uso nombre="Base de datos" usado={s.uso.base_mb} limite={s.uso.base_limite_mb} />
              <Uso nombre="Fotos y archivos" usado={s.uso.archivos_mb} limite={s.uso.archivos_limite_mb} />
            </section>
          </Tarjeta>
        )}

        <Tarjeta relleno="amplio">
          <section aria-label="Avisos por Telegram" className="flex flex-col gap-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h3 className="text-lg font-semibold">Avisos por Telegram</h3>
                <p className="text-sm text-tinta-3">{s.telegram_configurado ? "El bot está configurado." : "Falta configurar el bot: los avisos no le llegan a nadie."}</p>
              </div>
              <FormularioAccion
                accion={probarTelegram}
                ocultos={{}}
                texto="Probar Telegram"
                etiqueta="Mandar un mensaje de prueba por Telegram"
                volver="/plataforma?vista=salud"
                exito="Mensaje enviado."
                className="flex w-full flex-col items-start gap-1 sm:w-auto sm:max-w-56 sm:items-end sm:text-right"
              />
            </div>
            {!s.telegram || s.telegram.length === 0 ? (
              <p className="text-base text-tinta-2">Todavía no se mandó ningún mensaje.</p>
            ) : (
              <ul aria-label="Últimos mensajes" className="flex flex-col divide-y divide-borde">
                {s.telegram.map((t, i) => (
                  <li key={`${t.en}-${i}`} className="flex flex-col gap-1 py-2 first:pt-0 last:pb-0">
                    <p className="text-sm break-words">{t.texto.replace(/^TrakRoad · /, "")}</p>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-tinta-2">
                      <Chip tono={TELEGRAM[t.estado].tono}>{TELEGRAM[t.estado].texto}</Chip>
                      <span className="tabular-nums">{fechaHora(t.en)}</span>
                      {t.error && t.estado !== "llego" && <span className="break-words">{t.error}</span>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </Tarjeta>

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
          <h3 className="text-lg font-semibold">Historial de alertas (30 días)</h3>
          {s.recientes.length === 0 ? (
            <p className="mt-2 text-base text-tinta-2">Ninguno.</p>
          ) : (
            <ul className="mt-2 flex flex-col divide-y divide-borde">
              {s.recientes.map((a) => (
                <li key={`${a.desde}-${a.texto}`} className="py-2 text-sm first:pt-0 last:pb-0">
                  <p className="text-base break-words">
                    {a.texto.replace(/^\S+ /, "")}
                    {a.empresa ? ` (${a.empresa})` : ""}
                  </p>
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
