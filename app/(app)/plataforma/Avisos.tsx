import { Chip, Tarjeta, type TonoChip } from "@/components/ui";
import { type AvisoPlataforma, aCampoArgentina, estadoAviso, type EstadoAviso, type EventoAviso, TONOS_AVISO } from "@/lib/avisos";
import { formatearFecha } from "@/lib/formato";
import { eliminarAviso, terminarAviso } from "./acciones";
import { FormularioAccion } from "./FormularioAccion";
import { NuevoAviso } from "./NuevoAviso";

const hora = new Intl.DateTimeFormat("es-AR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Argentina/Buenos_Aires" });
const cuando = (iso: string) => `${formatearFecha(iso)} ${hora.format(new Date(iso))}`;

const ESTADO: Record<EstadoAviso, { tono: TonoChip; texto: string }> = {
  vigente: { tono: "exito", texto: "Se está mostrando" },
  programado: { tono: "info", texto: "Programado" },
  terminado: { tono: "neutro", texto: "Terminado" },
};
const TONO_CHIP: Record<AvisoPlataforma["tono"], TonoChip> = { info: "neutro", advertencia: "advertencia", urgente: "peligro" };
const EVENTO: Record<EventoAviso["evento"], { tono: TonoChip; texto: string }> = {
  publicado: { tono: "exito", texto: "Publicado" },
  terminado: { tono: "advertencia", texto: "Apagado antes" },
  eliminado: { tono: "peligro", texto: "Eliminado" },
};

/**
 * Avisos a los usuarios: publicar uno nuevo, ver los últimos (se terminan antes de tiempo o se eliminan
 * de la lista) y el registro de cuándo se prendió y apagó cada uno, incluidos los eliminados.
 */
export function Avisos({
  avisos,
  registro,
  empresas,
  ahora,
}: {
  avisos: AvisoPlataforma[];
  registro: EventoAviso[];
  empresas: { id: string; nombre: string }[];
  ahora: Date;
}) {
  const desde = aCampoArgentina(ahora);
  const hasta = aCampoArgentina(new Date(ahora.getTime() + 24 * 3600 * 1000));
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:items-start">
      <Tarjeta relleno="amplio">
        <h2 className="mb-3 text-lg font-semibold">Nuevo aviso</h2>
        <NuevoAviso empresas={empresas} desde={desde} hasta={hasta} />
      </Tarjeta>

      <section aria-label="Avisos publicados" className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Avisos publicados</h2>
        {avisos.length === 0 ? (
          <Tarjeta>Todavía no publicaste ningún aviso.</Tarjeta>
        ) : (
          <ul className="flex flex-col gap-3">
            {avisos.map((a) => {
              const estado = estadoAviso(a, ahora);
              return (
                <li key={a.id}>
                  <Tarjeta acento={estado === "vigente" ? "exito" : "ninguno"}>
                    <p className="text-base break-words">{a.texto}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-tinta-3">
                      <Chip tono={ESTADO[estado].tono}>{ESTADO[estado].texto}</Chip>
                      <Chip tono={TONO_CHIP[a.tono]}>{TONOS_AVISO.find((t) => t.valor === a.tono)?.texto}</Chip>
                      <span>Para {a.empresa ?? "todas las empresas"}</span>
                    </div>
                    <p className="mt-1 text-sm text-tinta-3">
                      Del {cuando(a.desde)} al {cuando(a.terminado_en && a.terminado_en < a.hasta ? a.terminado_en : a.hasta)}
                      {a.terminado_en && " (terminado antes)"}
                    </p>
                    <div className="mt-2 flex flex-wrap items-start gap-2">
                      {estado !== "terminado" && (
                        <FormularioAccion
                          accion={terminarAviso}
                          ocultos={{ id: a.id }}
                          texto="Terminar ahora"
                          etiqueta={`Terminar ahora el aviso «${a.texto.slice(0, 40)}»`}
                          volver="/plataforma?vista=avisos"
                          className="flex flex-col items-start gap-1"
                        />
                      )}
                      <details className="group">
                        <summary
                          aria-label={`Eliminar el aviso «${a.texto.slice(0, 40)}»`}
                          className="inline-flex min-h-toque cursor-pointer list-none items-center rounded-xl px-3 text-sm font-semibold text-peligro hover:bg-peligro-suave [&::-webkit-details-marker]:hidden"
                        >
                          Eliminar
                        </summary>
                        <div className="mt-2 rounded-xl border border-borde p-3">
                          <p className="text-sm text-tinta-2">
                            {estado === "terminado"
                              ? "Sale de esta lista. Queda en el registro de abajo."
                              : "Se apaga ya mismo y sale de esta lista. Queda en el registro de abajo."}
                          </p>
                          <FormularioAccion
                            accion={eliminarAviso}
                            ocultos={{ id: a.id }}
                            texto="Sí, eliminar"
                            etiqueta={`Sí, eliminar el aviso «${a.texto.slice(0, 40)}»`}
                            variante="peligro"
                            volver="/plataforma?vista=avisos"
                            className="mt-2 flex flex-col items-start gap-1"
                          />
                        </div>
                      </details>
                    </div>
                  </Tarjeta>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-label="Registro de prendidos y apagados" className="flex flex-col gap-3 lg:col-span-2">
        <div>
          <h2 className="text-lg font-semibold">Registro de prendidos y apagados</h2>
          <p className="text-sm text-tinta-3">Cada vez que un aviso se publica, se apaga antes de tiempo o se elimina. Los eliminados quedan acá.</p>
        </div>
        {registro.length === 0 ? (
          <Tarjeta>Todavía no hay movimientos.</Tarjeta>
        ) : (
          <div className="rounded-tarjeta bg-superficie shadow-tarjeta">
            <ul className="divide-y divide-borde">
              {registro.map((e) => (
                <li key={e.id} className="flex flex-col gap-1 px-4 py-3 lg:flex-row lg:items-baseline lg:gap-4">
                  <span className="shrink-0 text-sm whitespace-nowrap text-tinta-3 tabular-nums lg:w-44">{cuando(e.en)}</span>
                  <span className="shrink-0 lg:w-32">
                    <Chip tono={EVENTO[e.evento].tono}>{EVENTO[e.evento].texto}</Chip>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block break-words">{e.texto}</span>
                    <span className="block text-sm text-tinta-3">
                      Para {e.empresa ?? "todas las empresas"} · {e.evento === "publicado" ? "se muestra" : "era"} del {cuando(e.desde)} al {cuando(e.hasta)}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
