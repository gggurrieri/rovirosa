import { Chip, Tarjeta, type TonoChip } from "@/components/ui";
import { type AvisoPlataforma, aCampoArgentina, estadoAviso, type EstadoAviso, TONOS_AVISO } from "@/lib/avisos";
import { formatearFecha } from "@/lib/formato";
import { terminarAviso } from "./acciones";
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

/** Avisos a los usuarios: publicar uno nuevo y ver los últimos (se terminan antes de tiempo, no se borran). */
export function Avisos({ avisos, empresas, ahora }: { avisos: AvisoPlataforma[]; empresas: { id: string; nombre: string }[]; ahora: Date }) {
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
                    {estado !== "terminado" && (
                      <FormularioAccion
                        accion={terminarAviso}
                        ocultos={{ id: a.id }}
                        texto="Terminar ahora"
                        etiqueta={`Terminar ahora el aviso «${a.texto.slice(0, 40)}»`}
                        volver="/plataforma?vista=avisos"
                        className="mt-2 flex flex-col items-start gap-1"
                      />
                    )}
                  </Tarjeta>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
