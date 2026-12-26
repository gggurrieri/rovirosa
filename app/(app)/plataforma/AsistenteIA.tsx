import { Aviso, Chip, Tarjeta } from "@/components/ui";
import { Campo, estiloCampo } from "@/components/ui/Campo";
import type { AsistenteIAPlataforma, EmpresaIA } from "@/lib/datos-plataforma";
import { formatearFecha } from "@/lib/formato";
import { cambiarAsistenteIA, cambiarTopeIAGlobal } from "./acciones";
import { FormularioAccion } from "./FormularioAccion";

const dolares = new Intl.NumberFormat("es-AR", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 3 });
/** Millonésimas de dólar → «US$ 0,42». */
export const costo = (micro: number) => dolares.format(micro / 1_000_000);
const numero = new Intl.NumberFormat("es-AR");

const RESULTADO: Record<string, string> = {
  respondida: "Respondió con datos",
  sin_herramienta: "No sabía responder",
  fallback_verificador: "Número sin respaldo (mostró el resumen)",
  fallback_api: "Error de la API (respondió la beta)",
  fallback_lento: "Tardó demasiado (respondió la beta)",
  fallback_sin_credito: "Sin crédito en Anthropic",
  rechazo: "El modelo no quiso responder",
  tope_empresa: "Tope de la empresa",
  tope_global: "Tope general",
  reservada: "En curso o abandonada",
};

const PROPUESTA: Record<string, string> = {
  confirmada: "Confirmadas",
  deshecha: "Confirmadas y deshechas",
  descartada: "Descartadas («No»)",
  sin_respuesta: "Sin respuesta",
  error: "Fallaron al confirmar",
  propuesta: "Esperando respuesta",
};

/**
 * Asistente con IA: el tope general y, para la empresa elegida, el modo (beta o con IA) y su tope
 * diario. Solo soporte con Face ID (la base no lo devuelve a nadie más); cambiar pide Face ID reciente.
 */
export function AsistenteIA({ a, elegida }: { a: AsistenteIAPlataforma; elegida: { id: string; nombre: string } }) {
  const volver = `/plataforma?vista=asistente&empresa=${elegida.id}`;
  const e: EmpresaIA | undefined = a.empresas.find((x) => x.id === elegida.id);
  const modo = e?.modo ?? "beta";
  // Sin el «Asistente beta» nadie ve el 💬: la IA no se puede prender (la base tampoco lo deja), pero sí apagar.
  const betaPrendido = e?.funcion_activa ?? false;
  const tope = e?.tope ?? 50;
  const costoMes = a.empresas.reduce((t, x) => t + x.mes_costo_micro_usd, 0);
  const sumaTopes = a.empresas.filter((x) => x.modo === "ia").reduce((t, x) => t + x.tope, 0);
  const resultados = Object.entries(a.por_resultado).sort((x, y) => y[1] - x[1]);
  const propuestas = Object.entries(a.propuestas_por_resultado ?? {}).sort((x, y) => y[1] - x[1]);
  return (
    <Tarjeta relleno="amplio">
      <section aria-label="Asistente con IA" className="flex flex-col gap-4">
        <div>
          <h3 className="text-lg font-semibold">Asistente con IA</h3>
          <p className="text-sm text-tinta-3">
            Responde con los datos de la empresa y propone cambios de estado de viajes que la persona confirma. Si falla o se llega al tope, responde como la beta. El gasto real lo frena el límite de la
            consola de Anthropic.
          </p>
        </div>

        {!a.clave_cargada && (
          <Aviso tono="advertencia">Falta la clave ANTHROPIC_API_KEY en Netlify: todas las empresas responden como la beta.</Aviso>
        )}
        {sumaTopes > a.tope_global && (
          <Aviso tono="advertencia">
            Los topes de las empresas con IA suman {numero.format(sumaTopes)} y el general es {numero.format(a.tope_global)}: una empresa puede dejar sin cupo a las demás.
          </Aviso>
        )}
        {(a.por_resultado.fallback_sin_credito ?? 0) > 0 && (
          <Aviso tono="error">Este mes hubo consultas sin crédito en Anthropic: cargá saldo en la consola.</Aviso>
        )}

        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Dato titulo="Hoy, todas las empresas" valor={`${numero.format(a.usadas_hoy_global)} de ${numero.format(a.tope_global)}`} />
          <Dato titulo="Costo del mes, todas" valor={costo(costoMes)} />
          <Dato titulo={`Hoy, ${elegida.nombre}`} valor={modo === "ia" ? `${numero.format(e?.hoy ?? 0)} de ${numero.format(tope)}` : "En beta"} />
          <Dato
            titulo="Respondidas con datos (mes)"
            valor={e?.pct_respondidas === null || e?.pct_respondidas === undefined ? "—" : `${e.pct_respondidas} %`}
          />
        </dl>

        <div className="flex flex-col gap-3 border-t border-borde pt-3">
          <h4 className="text-base font-semibold">{elegida.nombre}</h4>
          {!betaPrendido && (
            <Aviso tono="info">
              {modo === "ia"
                ? "Está con IA, pero el «Asistente beta» está apagado (abajo): nadie de la empresa ve el 💬."
                : "Para responder con IA, primero prendé abajo el «Asistente beta» de esta empresa."}
            </Aviso>
          )}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
            <div className="flex items-center gap-3">
              <FormularioAccion
                accion={cambiarAsistenteIA}
                ocultos={{ empresa: elegida.id, modo: modo === "ia" ? "beta" : "ia", tope: String(tope) }}
                texto="Responder con IA"
                etiqueta={`Responder con IA en ${elegida.nombre}`}
                interruptor={modo === "ia"}
                bloqueado={modo !== "ia" && !betaPrendido ? "Primero prendé el «Asistente beta»." : undefined}
                exito={modo === "ia" ? "Listo: responde con IA." : "Listo: volvió a la beta."}
                volver={volver}
                className="flex flex-col gap-1"
              />
              <p className="text-base text-tinta-2">{modo === "ia" ? "Responde con IA" : "En beta (sin datos)"}</p>
            </div>
            <FormularioAccion
              accion={cambiarAsistenteIA}
              ocultos={{ empresa: elegida.id, modo }}
              texto="Guardar tope"
              volver={volver}
              exito="Guardado."
              className="flex flex-wrap items-end gap-2"
            >
              <div className="w-40">
                <Campo etiqueta="Consultas por día">
                  {(a11y) => <input {...a11y} name="tope" type="number" required inputMode="numeric" min={0} max={1000} defaultValue={tope} className={estiloCampo} />}
                </Campo>
              </div>
            </FormularioAccion>
          </div>
          {e && (
            <p className="text-sm text-tinta-3 tabular-nums">
              Este mes: {numero.format(e.mes_consultas)} {e.mes_consultas === 1 ? "consulta" : "consultas"} · {costo(e.mes_costo_micro_usd)}
              {e.hoy_rechazos_tope > 0 && ` · hoy ${e.hoy_rechazos_tope} sin cupo`}
              {e.abandonadas > 0 && ` · ${e.abandonadas} sin cerrar`}
              {e.mes_propuestas > 0 &&
                ` · ${numero.format(e.mes_propuestas)} ${e.mes_propuestas === 1 ? "cambio propuesto" : "cambios propuestos"}, ${numero.format(e.mes_confirmadas)} ${e.mes_confirmadas === 1 ? "confirmado" : "confirmados"}${e.mes_deshechas > 0 ? ` (${numero.format(e.mes_deshechas)} ${e.mes_deshechas === 1 ? "deshecho" : "deshechos"})` : ""}`}
            </p>
          )}
        </div>

        {(resultados.length > 0 || propuestas.length > 0 || a.por_herramienta.length > 0) && (
          <div className="grid gap-4 border-t border-borde pt-3 lg:grid-cols-2">
            {resultados.length > 0 && (
              <div>
                <h4 className="mb-1 text-base font-semibold">Cómo terminaron (mes, todas)</h4>
                <ul className="flex flex-col divide-y divide-borde">
                  {resultados.map(([r, n]) => (
                    <li key={r} className="flex justify-between gap-3 py-1.5 text-sm">
                      <span className="text-tinta-2">{RESULTADO[r] ?? r}</span>
                      <span className="font-semibold tabular-nums">{numero.format(n)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {propuestas.length > 0 && (
              <div>
                <h4 className="mb-1 text-base font-semibold">Cambios de estado propuestos (mes, todas)</h4>
                <ul className="flex flex-col divide-y divide-borde">
                  {propuestas.map(([r, n]) => (
                    <li key={r} className="flex justify-between gap-3 py-1.5 text-sm">
                      <span className="text-tinta-2">{PROPUESTA[r] ?? r}</span>
                      <span className="font-semibold tabular-nums">{numero.format(n)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {a.por_herramienta.length > 0 && (
              <div>
                <h4 className="mb-1 text-base font-semibold">Qué consultó (mes, todas)</h4>
                <ul className="flex flex-col divide-y divide-borde">
                  {a.por_herramienta.map((h) => (
                    <li key={h.herramienta} className="flex justify-between gap-3 py-1.5 text-sm">
                      <span className="break-all text-tinta-2">{h.herramienta}</span>
                      <span className="tabular-nums">
                        <span className="font-semibold">{numero.format(h.n)}</span> · {h.pct_respondidas} % con datos
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        <details className="border-t border-borde pt-3">
          <summary className="min-h-toque cursor-pointer text-base font-semibold">Tope general y cambios</summary>
          <div className="mt-3 flex flex-col gap-3">
            <FormularioAccion
              accion={cambiarTopeIAGlobal}
              ocultos={{}}
              texto="Cambiar tope general"
              volver={volver}
              exito="Guardado."
              className="flex flex-col gap-2 lg:max-w-xl"
            >
              <Campo etiqueta="Consultas por día, todas las empresas" ayuda="0 apaga la IA en todas (siguen con la beta).">
                {(a11y) => <input {...a11y} name="tope" type="number" required inputMode="numeric" min={0} max={100000} defaultValue={a.tope_global} className={estiloCampo} />}
              </Campo>
              <Campo etiqueta="Motivo">
                {(a11y) => <input {...a11y} name="motivo" maxLength={300} required minLength={5} className={estiloCampo} />}
              </Campo>
            </FormularioAccion>
            {a.cambios.length > 0 && (
              <ul aria-label="Cambios" className="flex flex-col divide-y divide-borde">
                {a.cambios.map((c, i) => (
                  <li key={`${c.en}-${i}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5 text-sm">
                    <span className="text-tinta-3">{formatearFecha(c.en)}</span>
                    <Chip tono="neutro">{c.empresa ?? "Todas"}</Chip>
                    <span className="break-words text-tinta-2">{textoCambio(c.despues)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </details>
      </section>
    </Tarjeta>
  );
}

function textoCambio(d: Record<string, unknown> | null): string {
  if (!d) return "";
  if ("tope_ia_diario" in d) return `Tope general: ${numero.format(Number(d.tope_ia_diario))}${d.motivo ? ` · ${String(d.motivo)}` : ""}`;
  return `${d.modo === "ia" ? "Con IA" : "Beta"} · tope ${numero.format(Number(d.tope_diario))}`;
}

function Dato({ titulo, valor }: { titulo: string; valor: string }) {
  return (
    <div className="rounded-control border border-borde px-3 py-2">
      <dt className="text-sm text-tinta-3">{titulo}</dt>
      <dd className="text-lg font-semibold break-words tabular-nums">{valor}</dd>
    </div>
  );
}
