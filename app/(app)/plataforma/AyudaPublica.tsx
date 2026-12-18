import { Tarjeta } from "@/components/ui";
import { temaPorClave } from "@/lib/ayuda";
import type { ResumenAyuda } from "@/lib/datos-plataforma";

const numero = (n: number) => n.toLocaleString("es-AR");
const DESDE: Record<string, string> = { login: "Ingreso", registro: "Crear usuario", desbloquear: "Bloqueo", recuperar: "Recuperar contraseña", directo: "Directo" };

/**
 * ¿Qué traba a la gente para entrar? Temas abiertos en la ayuda pública (/ayuda) y si sirvió.
 * Es anónimo: cualquiera puede sumar consultas, así que los números son orientativos.
 */
export function AyudaPublica({ a }: { a: ResumenAyuda }) {
  const votos = a.votos_si + a.votos_no;
  const temas = a.por_tema.filter((t) => t.n > 0);
  return (
    <section aria-label="Ayuda para entrar">
      <Tarjeta relleno="amplio">
        <h2 className="text-lg font-semibold">Ayuda para entrar (sin login)</h2>
        <p className="mt-1 text-sm text-tinta-2">Últimos {a.dias} días. Solo el tema abierto y si sirvió: sin personas ni empresas. Es anónimo, así que es orientativo.</p>
        {a.max_por_hora >= 100 && (
          <p role="alert" className="mt-3 rounded-control bg-advertencia-suave px-3 py-2 text-base text-advertencia-fuerte">
            ⚠️ Hubo una hora con {numero(a.max_por_hora)} consultas (el tope es 120): puede ser abuso, tomá estos números con cuidado.
          </p>
        )}
        {a.total === 0 ? (
          <p className="mt-3 text-base text-tinta-2">Todavía nadie abrió la ayuda.</p>
        ) : (
          <>
            <dl className="mt-3 grid grid-cols-2 gap-3 tabular-nums sm:grid-cols-3">
              <div>
                <dt className="text-sm text-tinta-2">Temas abiertos</dt>
                <dd className="text-xl font-bold">{numero(a.total)}</dd>
              </div>
              <div>
                <dt className="text-sm text-tinta-2">Le sirvió</dt>
                <dd className="text-xl font-bold">{votos ? `${Math.round((a.votos_si * 100) / votos)} %` : "—"}</dd>
                <dd className="text-sm text-tinta-3">{votos === 1 ? "1 voto" : `${numero(votos)} votos`}</dd>
              </div>
            </dl>
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              <Lista titulo="Qué temas abren" filas={temas.map((t) => ({ texto: temaPorClave(t.tema)?.titulo ?? t.tema, n: t.n, nota: t.si + t.no > 0 ? `👍 ${t.si} · 👎 ${t.no}` : undefined }))} />
              <Lista
                titulo="Desde dónde llegan"
                filas={Object.entries(a.por_desde)
                  .sort((x, y) => y[1] - x[1])
                  .map(([d, n]) => ({ texto: DESDE[d] ?? d, n }))}
              />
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
