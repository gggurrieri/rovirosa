import { Tarjeta } from "@/components/ui";
import { type ResumenAsistenteCrudo, resumirAsistente } from "@/lib/asistente-medicion";

const numero = (n: number) => n.toLocaleString("es-AR");

/**
 * ¿Sirve el asistente? Qué tipo de cosas le preguntan, cuántas no entiende y si la respuesta
 * sirvió. Solo tipos y pantallas: nunca el texto de la pregunta (Ley 25.326).
 */
export function Asistente({ a }: { a: ResumenAsistenteCrudo }) {
  const r = resumirAsistente(a);
  return (
    <section aria-label="Asistente" className="flex flex-col gap-3">
      <Tarjeta relleno="amplio">
        <h2 className="text-lg font-semibold">Asistente (prototipo)</h2>
        <p className="mt-1 text-sm text-tinta-2">Últimos {r.dias} días. Se guarda el tipo de pregunta, no lo que escribieron.</p>
        {r.total === 0 ? (
          <p className="mt-3 text-base text-tinta-2">Todavía nadie le preguntó nada.</p>
        ) : (
          <>
            <dl className="mt-3 grid grid-cols-2 gap-3 tabular-nums sm:grid-cols-4">
              <div>
                <dt className="text-sm text-tinta-2">Preguntas</dt>
                <dd className="text-xl font-bold">{numero(r.total)}</dd>
              </div>
              <div>
                <dt className="text-sm text-tinta-2">Personas</dt>
                <dd className="text-xl font-bold">{numero(r.personas)}</dd>
              </div>
              <div>
                <dt className="text-sm text-tinta-2">No la entendió</dt>
                <dd className={`text-xl font-bold ${r.pctNoSe !== null && r.pctNoSe >= 30 ? "text-peligro" : ""}`}>{r.pctNoSe === null ? "—" : `${r.pctNoSe} %`}</dd>
              </div>
              <div>
                <dt className="text-sm text-tinta-2">Le sirvió</dt>
                <dd className="text-xl font-bold">{r.pctSirvio === null ? "—" : `${r.pctSirvio} %`}</dd>
                <dd className="text-sm text-tinta-3">{r.votos === 1 ? "1 voto" : `${numero(r.votos)} votos`}</dd>
              </div>
            </dl>
            <div className="mt-4 grid gap-4 lg:grid-cols-3">
              <Lista titulo="Qué preguntan" filas={r.temas.map((t) => ({ texto: t.tema, n: t.n, nota: t.si + t.no > 0 ? `👍 ${t.si} · 👎 ${t.no}` : undefined }))} />
              <Lista titulo="Cómo preguntan" filas={r.vias.map((v) => ({ texto: v.via, n: v.n }))} />
              <Lista titulo="Desde qué pantalla" filas={r.pantallas.map((p) => ({ texto: p.ruta === "/" ? "Inicio" : p.ruta, n: p.n }))} />
            </div>
          </>
        )}
      </Tarjeta>
    </section>
  );
}

function Lista({ titulo, filas }: { titulo: string; filas: { texto: string; n: number; nota?: string }[] }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <h3 className="text-base font-semibold">{titulo}</h3>
      <ul className="flex flex-col divide-y divide-borde">
        {filas.map((f) => (
          <li key={f.texto} className="flex items-baseline justify-between gap-3 py-1.5 text-base">
            <span className="min-w-0 break-words">
              {f.texto}
              {f.nota && <span className="ml-2 text-sm text-tinta-3">{f.nota}</span>}
            </span>
            <span className="tabular-nums font-semibold">{numero(f.n)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
