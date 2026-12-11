import Link from "next/link";
import { formatearDNI, mensajeCliente } from "@/lib/constancias";
import { formatearFecha, hoyEnArgentina } from "@/lib/formato";
import { linkWhatsAppA, normalizarWhatsApp } from "@/lib/recordatorio";
import { crearClienteServidor } from "@/lib/supabase/server";
import { urlBase } from "@/lib/url-base";
import { AccionesConstancia } from "./AccionesConstancia";
import { LinkChofer } from "./LinkChofer";

type Constancia = {
  id: string;
  numero: number;
  fecha: string;
  receptor_nombre: string;
  receptor_dni: string;
  token: string;
  token_vence: string;
  token_anulado_en: string | null;
  anulada_en: string | null;
  anulada_motivo: string | null;
  clientes: { nombre: string; whatsapp: string | null } | null;
};

/** Entregas con firma: entregar desde la app, link para el chofer y constancias para mandar al cliente. */
export async function Constancias({
  activa,
  conLink,
  viajeId,
  estado,
  empresa,
  hayPendientes,
  vehiculos,
}: {
  /** Entrega con firma prendida para la empresa (si no, solo se ven las constancias que ya hay). */
  activa: boolean;
  /** El link del chofer sirve si entrega con firma o carga gastos. */
  conLink: boolean;
  viajeId: string;
  estado: string;
  empresa: string;
  hayPendientes: boolean;
  vehiculos: Map<string, string>;
}) {
  const supabase = await crearClienteServidor();
  const { data: filas } = await supabase
    .from("constancias")
    .select(
      "id, numero, fecha, receptor_nombre, receptor_dni, token, token_vence, token_anulado_en, anulada_en, anulada_motivo, clientes(nombre, whatsapp)",
    )
    .eq("viaje_id", viajeId)
    .order("numero");
  const constancias = (filas ?? []) as unknown as Constancia[];
  const { data: items } = constancias.length
    ? await supabase
        .from("constancia_items")
        .select("constancia_id, item_id")
        .in(
          "constancia_id",
          constancias.map((c) => c.id),
        )
    : { data: [] };
  const base = await urlBase();
  const hoy = hoyEnArgentina();
  const abierto = estado !== "cerrado" && estado !== "cancelado";
  const conLinkAhora = abierto && conLink && (hayPendientes || !activa);
  const { count: linksVigentes } = conLinkAhora
    ? await supabase
        .from("links_entrega")
        .select("id", { count: "exact", head: true })
        .eq("viaje_id", viajeId)
        .is("revocado_en", null)
        .gte("vence", hoy)
    : { count: 0 };
  if (constancias.length === 0 && !(abierto && activa) && !conLinkAhora)
    return null;

  return (
    <section
      aria-label="Entregas con firma"
      className="flex flex-col gap-3 rounded-2xl bg-white p-5 shadow-sm"
    >
      <h2 className="text-lg font-semibold">
        {activa || constancias.length > 0
          ? "Entregas con firma"
          : "Link del chofer"}
      </h2>
      {conLinkAhora && (
        <LinkChofer viajeId={viajeId} hayLink={(linksVigentes ?? 0) > 0} />
      )}
      {constancias.length === 0 ? (
        activa && (
          <p className="text-base text-slate-600">
            Todavía no hay constancias. Cada entrega con firma genera una, en
            PDF.
          </p>
        )
      ) : (
        <ul className="flex flex-col divide-y divide-slate-100">
          {constancias.map((c) => {
            const autos = (items ?? [])
              .filter((i) => i.constancia_id === c.id)
              .map((i) => vehiculos.get(i.item_id) ?? "auto");
            const link = `${base}/constancia/${c.token}`;
            const numero = normalizarWhatsApp(c.clientes?.whatsapp ?? "");
            const texto = mensajeCliente({
              cliente: c.clientes?.nombre ?? "",
              empresa,
              autos,
              link,
            });
            const linkVigente = !c.token_anulado_en && c.token_vence >= hoy;
            if (c.anulada_en) {
              return (
                <li key={c.id} className="py-3 text-sm text-slate-600">
                  <span className="line-through">
                    N° {c.numero} · {c.clientes?.nombre} · recibió{" "}
                    {c.receptor_nombre}
                  </span>{" "}
                  · Anulada: {c.anulada_motivo}
                </li>
              );
            }
            return (
              <li key={c.id} className="py-3">
                <AccionesConstancia
                  viajeId={viajeId}
                  id={c.id}
                  numero={c.numero}
                  linkVigente={linkVigente}
                  anulable={abierto}
                >
                  <p className="text-base">
                    <span className="font-semibold">N° {c.numero}</span> ·{" "}
                    {formatearFecha(c.fecha)} · {c.clientes?.nombre}
                  </p>
                  <p className="text-sm text-slate-600">
                    Recibió {c.receptor_nombre} (DNI{" "}
                    {formatearDNI(c.receptor_dni)}) · {autos.join(", ")}
                  </p>
                  {!linkVigente && (
                    <p className="text-sm text-amber-800">
                      El link para el cliente venció o se anuló.
                    </p>
                  )}
                  <div className="flex flex-wrap gap-x-4">
                    {linkVigente && (
                      <Link
                        href={`/viajes/${viajeId}/constancias/${c.numero}`}
                        className="flex min-h-11 items-center text-sm font-medium text-sky-700"
                      >
                        📄 Ver constancia
                      </Link>
                    )}
                    {linkVigente && (
                      <a
                        href={
                          numero
                            ? linkWhatsAppA(numero, texto)
                            : `https://wa.me/?text=${encodeURIComponent(texto)}`
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex min-h-11 items-center text-sm font-medium text-emerald-800"
                      >
                        📲 Mandar al cliente
                      </a>
                    )}
                  </div>
                </AccionesConstancia>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
