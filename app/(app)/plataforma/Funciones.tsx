import { Boton, Chip, Tarjeta } from "@/components/ui";
import { formatearFecha } from "@/lib/formato";
import { estadoFuncion, type FuncionesPlataforma } from "@/lib/funciones";
import { cambiarFuncion } from "./acciones";
import { SelectorEmpresa } from "./SelectorEmpresa";

const hora = new Intl.DateTimeFormat("es-AR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Argentina/Buenos_Aires" });

/**
 * Prender y apagar funcionalidades: por empresa y, para emergencias, para todas.
 * Apagada: no aparece en menús ni pantallas y la base no deja cargar datos nuevos. Lo cargado no se borra.
 */
export function Funciones({ f, elegida }: { f: FuncionesPlataforma; elegida: string | undefined }) {
  const empresa = f.empresas.find((e) => e.id === elegida) ?? f.empresas[0];
  const nombre = (clave: string) => f.catalogo.find((c) => c.clave === clave)?.nombre ?? clave;
  return (
    <div className="flex flex-col gap-5">
      <p className="text-base text-tinta-2">
        Apagada, una funcionalidad no aparece en el menú ni en las pantallas, y la base no deja cargar datos nuevos. Lo que ya se cargó no se borra.
      </p>

      {empresa && (
        <section aria-label="Funcionalidades por empresa" className="flex flex-col gap-3">
          <SelectorEmpresa empresas={f.empresas} elegida={empresa.id} vista="funciones" />
          <h2 className="text-xl font-bold break-words">{empresa.nombre}</h2>
          <ul aria-label={`Funcionalidades de ${empresa.nombre}`} className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {f.catalogo.map((c) => {
              const s = estadoFuncion(c, empresa, f.catalogo);
              return (
                <li key={c.clave}>
                  <Tarjeta acento={s.activa ? "exito" : "ninguno"} className="h-full">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-lg font-semibold break-words">{c.nombre}</h3>
                        <p className="text-sm text-tinta-3">{c.descripcion}</p>
                      </div>
                      <form action={cambiarFuncion} className="shrink-0">
                        <input type="hidden" name="empresa" value={empresa.id} />
                        <input type="hidden" name="funcion" value={c.clave} />
                        <input type="hidden" name="activo" value={s.propia ? "no" : "si"} />
                        <Boton
                          type="submit"
                          variante={s.propia ? "secundario" : "principal"}
                          tamano="compacto"
                          aria-label={`${s.propia ? "Apagar" : "Prender"} ${c.nombre} en ${empresa.nombre}`}
                        >
                          {s.propia ? "Apagar" : "Prender"}
                        </Boton>
                      </form>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-tinta-3">
                      <Chip tono={s.activa ? "exito" : "neutro"}>{s.activa ? "Prendida" : "Apagada"}</Chip>
                      {s.motivo && s.motivo !== "Apagada" && <span className="font-medium text-tinta-2">{s.motivo.replace(/^Apagada /, "")}</span>}
                      <span>{s.elegida ? "Elegido para esta empresa" : "Como viene por defecto"}</span>
                      {c.depende_de && !s.motivo?.includes("porque") && <span>Necesita «{nombre(c.depende_de)}»</span>}
                    </div>
                  </Tarjeta>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <details className="rounded-tarjeta bg-superficie px-4 shadow-tarjeta">
        <summary className="flex min-h-toque cursor-pointer items-center text-base font-semibold">Interruptor general (para emergencias)</summary>
        <div className="flex flex-col gap-2 pb-4">
          <p className="text-sm text-tinta-3">Apaga una funcionalidad en todas las empresas a la vez, por ejemplo si se rompe. Al prenderla, cada empresa vuelve a lo que tenía.</p>
          <ul aria-label="Interruptor general" className="flex flex-col divide-y divide-borde">
            {f.catalogo.map((c) => (
              <li key={c.clave} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className="text-base font-medium break-words">{c.nombre}</p>
                  <p className={`text-sm ${c.apagada_global ? "font-semibold text-peligro" : "text-tinta-3"}`}>
                    {c.apagada_global ? "Apagada para todas" : "Cada empresa decide"}
                  </p>
                </div>
                <form action={cambiarFuncion} className="shrink-0">
                  <input type="hidden" name="empresa" value="" />
                  <input type="hidden" name="funcion" value={c.clave} />
                  <input type="hidden" name="activo" value={c.apagada_global ? "si" : "no"} />
                  <Boton type="submit" variante="secundario" tamano="compacto" aria-label={`${c.apagada_global ? "Prender" : "Apagar"} ${c.nombre} para todas las empresas`}>
                    {c.apagada_global ? "Prender para todas" : "Apagar para todas"}
                  </Boton>
                </form>
              </li>
            ))}
          </ul>
        </div>
      </details>

      <Tarjeta relleno="amplio">
        <section aria-label="Últimos cambios">
          <h3 className="text-lg font-semibold">Últimos cambios</h3>
          {f.cambios.length === 0 ? (
            <p className="mt-2 text-base text-tinta-2">Todavía no se cambió nada: todas las empresas tienen lo que viene por defecto.</p>
          ) : (
            <ul className="mt-2 flex flex-col divide-y divide-borde">
              {f.cambios.map((x, i) => (
                <li key={`${x.en}-${i}`} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2 text-base">
                  <span className="min-w-0 break-words">
                    {x.activa ? "Prendió" : "Apagó"} <strong>{nombre(x.funcion)}</strong> {x.empresa ? `en ${x.empresa}` : "para todas las empresas"}
                  </span>
                  <span className="text-sm text-tinta-3">
                    {formatearFecha(x.en)} {hora.format(new Date(x.en))}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </Tarjeta>
    </div>
  );
}
