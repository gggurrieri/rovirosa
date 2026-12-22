import Link from "next/link";
import { MandarConstancia } from "@/components/entrega/MandarConstancia";
import { formatearDNI } from "@/lib/constancias";
import type { CanalEnvio, EnvioConstancia } from "@/lib/envio-constancia";
import { formatearFecha, hoyEnArgentina } from "@/lib/formato";
import { crearClienteServidor } from "@/lib/supabase/server";
import { urlBase } from "@/lib/url-base";
import { AccionesConstancia } from "./AccionesConstancia";
import { LinkChofer } from "./LinkChofer";
import { RefrescarAlVolver } from "./RefrescarAlVolver";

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
  cliente_id: string;
  clientes: { nombre: string; whatsapp: string | null; email: string | null } | null;
};

type FilaEnvio = { constancia_id: string; canal: CanalEnvio; enviado_por: string | null; enviado_en: string };

/** Entregas con firma: entregar desde la app, link para el chofer y constancias para mandar al cliente. */
export async function Constancias({
  activa,
  conLink,
  viajeId,
  estado,
  empresa,
  remitente,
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
  /** Nombre del usuario (firma del mail al cliente). */
  remitente: string | null;
  hayPendientes: boolean;
  vehiculos: Map<string, string>;
}) {
  const supabase = await crearClienteServidor();
  const { data: filas } = await supabase
    .from("constancias")
    .select(
      "id, numero, fecha, receptor_nombre, receptor_dni, token, token_vence, token_anulado_en, anulada_en, anulada_motivo, cliente_id, clientes(nombre, whatsapp, email)",
    )
    .eq("viaje_id", viajeId)
    .order("numero");
  const constancias = (filas ?? []) as unknown as Constancia[];
  const ids = constancias.map((c) => c.id);
  // Autos y envíos de todas las constancias juntos (sin una consulta por constancia).
  const [{ data: items }, envios] = await Promise.all([
    ids.length ? supabase.from("constancia_items").select("constancia_id, item_id").in("constancia_id", ids) : Promise.resolve({ data: [] }),
    ids.length
      ? supabase.from("constancia_envios").select("constancia_id, canal, enviado_por, enviado_en").in("constancia_id", ids).order("enviado_en", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
  ]);
  const filasEnvio = (envios.data ?? []) as FilaEnvio[];
  const usuarios = [...new Set(filasEnvio.map((e) => e.enviado_por).filter((u): u is string => Boolean(u)))];
  const { data: perfiles } = usuarios.length ? await supabase.from("perfiles").select("user_id, nombre").in("user_id", usuarios) : { data: [] };
  const nombres = new Map((perfiles ?? []).map((p) => [String(p.user_id), String(p.nombre)]));
  const enviosDe = (id: string): EnvioConstancia[] =>
    filasEnvio.filter((e) => e.constancia_id === id).map((e) => ({ canal: e.canal, enviado_en: e.enviado_en, nombre: (e.enviado_por && nombres.get(e.enviado_por)) || null }));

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
  if (constancias.length === 0 && !(abierto && activa) && !conLinkAhora) return null;

  return (
    <section id="constancias" aria-label="Entregas con firma" className="flex scroll-mt-20 flex-col gap-3 rounded-tarjeta bg-superficie p-5 shadow-tarjeta">
      <h2 className="text-lg font-semibold">{activa || constancias.length > 0 ? "Entregas con firma" : "Link del chofer"}</h2>
      {/* Un solo refresco al volver de WhatsApp o del mail, si hay algo para mandar */}
      {constancias.some((c) => !c.anulada_en && !c.token_anulado_en && c.token_vence >= hoy) && <RefrescarAlVolver />}
      {conLinkAhora && <LinkChofer viajeId={viajeId} hayLink={(linksVigentes ?? 0) > 0} />}
      {constancias.length === 0 ? (
        activa && <p className="text-base text-tinta-3">Todavía no hay constancias. Cada entrega con firma genera una, en PDF.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-borde-suave">
          {constancias.map((c) => {
            const autos = (items ?? []).filter((i) => i.constancia_id === c.id).map((i) => vehiculos.get(i.item_id) ?? "auto");
            const linkVigente = !c.token_anulado_en && c.token_vence >= hoy;
            if (c.anulada_en) {
              return (
                <li key={c.id} className="py-3 text-sm text-tinta-3">
                  <span className="line-through">
                    N° {c.numero} · {c.clientes?.nombre} · recibió {c.receptor_nombre}
                  </span>{" "}
                  · Anulada: {c.anulada_motivo}
                </li>
              );
            }
            const deEsta = enviosDe(c.id);
            return (
              <li key={c.id} className="py-3">
                <AccionesConstancia viajeId={viajeId} id={c.id} numero={c.numero} linkVigente={linkVigente} anulable={abierto}>
                  <p className="text-base">
                    <span className="font-semibold">N° {c.numero}</span> · {formatearFecha(c.fecha)} · {c.clientes?.nombre}
                  </p>
                  <p className="text-sm text-tinta-3">
                    Recibió {c.receptor_nombre} (DNI {formatearDNI(c.receptor_dni)}) · {autos.join(", ")}
                  </p>
                  {!linkVigente && <p className="text-sm text-advertencia-fuerte">El link para el cliente venció o se anuló.</p>}
                  {linkVigente && (
                    <Link href={`/viajes/${viajeId}/constancias/${c.numero}`} className="flex min-h-toque items-center self-start text-sm font-medium text-primario">
                      <span aria-hidden="true">📄</span>&nbsp;Ver constancia
                    </Link>
                  )}
                </AccionesConstancia>
                {/* Mandar al cliente: solo con el link vigente (si venció, primero «Link nuevo») */}
                {linkVigente && c.clientes && (
                  <div className="mt-2">
                    <MandarConstancia
                      key={`${c.id}-${c.token}-${deEsta.length}-${c.clientes.whatsapp ?? ""}-${c.clientes.email ?? ""}-${c.token_vence}`}
                      viajeId={viajeId}
                      numero={c.numero}
                      envio={{
                        constanciaId: c.id,
                        token: c.token,
                        link: `${base}/constancia/${c.token}`,
                        vence: c.token_vence,
                        fecha: c.fecha,
                        cliente: { id: c.cliente_id, nombre: c.clientes.nombre, whatsapp: c.clientes.whatsapp, email: c.clientes.email },
                      }}
                      autos={autos}
                      empresa={empresa}
                      remitente={remitente}
                      envios={deEsta}
                      errorEnvios={Boolean(envios.error)}
                      tamano="normal"
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
