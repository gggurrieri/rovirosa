import { Aviso, Boton, Chip, Tarjeta } from "@/components/ui";
import { temaDe } from "@/lib/asistente-medicion";
import type { PreguntasBeta } from "@/lib/datos-plataforma";
import { formatearFecha } from "@/lib/formato";
import { cambiarFuncion } from "./acciones";

const hora = new Intl.DateTimeFormat("es-AR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Argentina/Buenos_Aires" });

/**
 * Asistente beta de una empresa: el interruptor y lo que preguntó el dueño, con sus palabras.
 * Solo soporte con Face ID (la base no lo devuelve a nadie más). A los 90 días el texto se vence.
 */
export function AsistenteBeta({ empresa, nombre, p }: { empresa: string; nombre: string; p: PreguntasBeta }) {
  return (
    <Tarjeta relleno="amplio">
      <section aria-label="Asistente beta" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-lg font-semibold">Asistente beta</h3>
            <p className="text-sm text-tinta-3">
              {p.activo
                ? `Prendido${p.desde ? ` desde el ${formatearFecha(p.desde)}` : ""}: el dueño ve el 💬 y guardamos lo que pregunta.`
                : "Apagado: nadie de la empresa ve el asistente."}
            </p>
          </div>
          <form action={cambiarFuncion}>
            <input type="hidden" name="empresa" value={empresa} />
            <input type="hidden" name="funcion" value="asistente_beta" />
            <input type="hidden" name="activo" value={p.activo ? "no" : "si"} />
            <Boton type="submit" variante={p.activo ? "secundario" : "principal"} tamano="compacto" aria-label={`${p.activo ? "Apagar" : "Prender"} el asistente beta de ${nombre}`}>
              {p.activo ? "Apagar" : "Prender"}
            </Boton>
          </form>
        </div>

        {p.sin_vencer > 0 && (
          <Aviso tono="error">
            Hay {p.sin_vencer} {p.sin_vencer === 1 ? "pregunta" : "preguntas"} de más de 90 días con el texto: la tarea que lo borra no está corriendo. Revisá
            «trakroad-vencer-preguntas» en Supabase.
          </Aviso>
        )}
        {p.total === 0 ? (
          <p className="text-base text-tinta-2">Todavía no preguntó nada.</p>
        ) : (
          <>
            <p className="text-sm text-tinta-2">
              {p.total} {p.total === 1 ? "pregunta" : "preguntas"} en total{p.total > p.ultimas.length ? ` · las últimas ${p.ultimas.length}` : ""}. El texto se vence a los 90 días.
            </p>
            <ul aria-label="Preguntas" className="flex flex-col divide-y divide-borde">
              {p.ultimas.map((q, i) => (
                <li key={`${q.en}-${i}`} className="flex flex-col gap-1 py-2">
                  <p className={`text-base break-words ${q.texto ? "" : "text-tinta-3 italic"}`}>{q.texto ?? "Texto vencido (90 días)"}</p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-tinta-3">
                    <Chip tono={q.clave === "noSe" || q.clave === "fueraDeTema" ? "advertencia" : "neutro"}>{temaDe(q.clave)}</Chip>
                    <span>
                      {formatearFecha(q.en)} {hora.format(new Date(q.en))}
                    </span>
                    <span>{q.via === "dictado" ? "Dictada" : "Escrita"}</span>
                    <span>en {q.ruta === "/" ? "Inicio" : q.ruta}</span>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </Tarjeta>
  );
}
