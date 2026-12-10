import { Aviso, Chip, estiloCampo, Tarjeta } from "@/components/ui";
import { formatearFecha } from "@/lib/formato";
import { estadoFuncion, type FuncionesPlataforma } from "@/lib/funciones";
import { cambiarFuncion } from "./acciones";
import { FormularioAccion } from "./FormularioAccion";
import { SelectorEmpresa } from "./SelectorEmpresa";

const hora = new Intl.DateTimeFormat("es-AR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Argentina/Buenos_Aires" });

/**
 * Prender y apagar funcionalidades: por empresa y, para emergencias, para todas (con motivo).
 * Apagada: no aparece en menús ni pantallas y la base no deja cargar datos nuevos. Lo cargado no se borra.
 * Cambiar pide haber entrado con Face ID hace 15 minutos o menos (lo controla la base).
 */
export function Funciones({ f, elegida }: { f: FuncionesPlataforma; elegida: string | undefined }) {
  const empresa = f.empresas.find((e) => e.id === elegida) ?? f.empresas[0];
  const nombre = (clave: string) => f.catalogo.find((c) => c.clave === clave)?.nombre ?? clave;
  const volver = `/plataforma?vista=funciones${empresa ? `&empresa=${empresa.id}` : ""}`;
  // Fotos obligatorias: si se apagan las fotos (o la entrega con firma), las entregas dejan de pedirlas.
  const fotosSuspendidas = empresa?.fotos_obligatorias && !empresa.activas.includes("fotos");
  return (
    <div className="flex flex-col gap-5">
      <p className="text-base text-tinta-2">
        Apagada, una funcionalidad no aparece en el menú ni en las pantallas, y la base no deja cargar datos nuevos. Lo que ya se cargó no se borra.
      </p>

      {empresa && (
        <section aria-label="Funcionalidades por empresa" className="flex flex-col gap-3">
          <SelectorEmpresa empresas={f.empresas} elegida={empresa.id} vista="funciones" />
          <h2 className="text-xl font-bold break-words">{empresa.nombre}</h2>
          {fotosSuspendidas && (
            <Aviso tono="advertencia">
              {empresa.nombre} pide fotos obligatorias al retirar y entregar, pero las fotos están apagadas: las entregas se hacen sin fotos. El dueño lo ve en
              Configuración → Empresa.
            </Aviso>
          )}
          <ul aria-label={`Funcionalidades de ${empresa.nombre}`} className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {f.catalogo.map((c) => {
              const s = estadoFuncion(c, empresa, f.catalogo);
              const avisoFotos = s.propia && empresa.fotos_obligatorias && (c.clave === "fotos" || c.clave === "constancia");
              return (
                <li key={c.clave}>
                  <Tarjeta acento={s.activa ? "exito" : "ninguno"} className="h-full">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-lg font-semibold break-words">{c.nombre}</h3>
                        <p className="text-sm text-tinta-3">{c.descripcion}</p>
                      </div>
                      <FormularioAccion
                        accion={cambiarFuncion}
                        ocultos={{ empresa: empresa.id, funcion: c.clave, activo: s.propia ? "no" : "si" }}
                        texto={s.propia ? "Apagar" : "Prender"}
                        etiqueta={`${s.propia ? "Apagar" : "Prender"} ${c.nombre} en ${empresa.nombre}`}
                        variante={s.propia ? "secundario" : "principal"}
                        volver={volver}
                        className="flex max-w-44 shrink-0 flex-col items-end gap-1 text-right"
                      />
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-tinta-3">
                      <Chip tono={s.activa ? "exito" : "neutro"}>{s.activa ? "Prendida" : "Apagada"}</Chip>
                      {s.motivo && s.motivo !== "Apagada" && <span className="font-medium text-tinta-2">{s.motivo.replace(/^Apagada /, "")}</span>}
                      <span>{s.elegida ? "Elegido para esta empresa" : "Como viene por defecto"}</span>
                      {c.depende_de && !s.motivo?.includes("porque") && <span>Necesita «{nombre(c.depende_de)}»</span>}
                    </div>
                    {avisoFotos && <p className="mt-2 text-sm font-medium text-advertencia-fuerte">Esta empresa pide fotos obligatorias: si la apagás, las entregas dejan de pedirlas.</p>}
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
          <p className="text-sm text-tinta-3">
            Apaga una funcionalidad en todas las empresas a la vez, por ejemplo si se rompe. Al prenderla, cada empresa vuelve a lo que tenía. Contá el motivo: queda
            registrado.
          </p>
          <ul aria-label="Interruptor general" className="flex flex-col divide-y divide-borde">
            {f.catalogo.map((c) => (
              <li key={c.clave} className="flex flex-col gap-2 py-3">
                <div className="min-w-0">
                  <p className="text-base font-medium break-words">{c.nombre}</p>
                  <p className={`text-sm ${c.apagada_global ? "font-semibold text-peligro" : "text-tinta-3"}`}>
                    {c.apagada_global ? "Apagada para todas" : "Cada empresa decide"}
                  </p>
                </div>
                <FormularioAccion
                  accion={cambiarFuncion}
                  ocultos={{ empresa: "", funcion: c.clave, activo: c.apagada_global ? "si" : "no" }}
                  texto={c.apagada_global ? "Prender para todas" : "Apagar para todas"}
                  etiqueta={`${c.apagada_global ? "Prender" : "Apagar"} ${c.nombre} para todas las empresas`}
                  volver={volver}
                  className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-start"
                >
                  <input
                    name="motivo"
                    required
                    minLength={5}
                    maxLength={200}
                    placeholder="Motivo (por ejemplo: se rompió la carga de tickets)"
                    aria-label={`Motivo para ${c.apagada_global ? "prender" : "apagar"} ${c.nombre} para todas las empresas`}
                    className={`${estiloCampo} sm:max-w-md sm:flex-1`}
                  />
                </FormularioAccion>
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
                <li key={`${x.en}-${i}`} className="flex flex-col gap-0.5 py-2 text-base">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className="min-w-0 break-words">
                      {x.activa ? "Prendió" : "Apagó"} <strong>{nombre(x.funcion)}</strong> {x.empresa ? `en ${x.empresa}` : "para todas las empresas"}
                    </span>
                    <span className="text-sm text-tinta-3">
                      {formatearFecha(x.en)} {hora.format(new Date(x.en))}
                    </span>
                  </div>
                  {x.motivo && <span className="text-sm break-words text-tinta-2">Motivo: {x.motivo}</span>}
                </li>
              ))}
            </ul>
          )}
        </section>
      </Tarjeta>
    </div>
  );
}
