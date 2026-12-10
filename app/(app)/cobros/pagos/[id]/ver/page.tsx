import { exigirApp } from "@/lib/guardia";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BotonRecibo } from "@/components/BotonRecibo";
import { LinkVolver } from "@/components/ui";
import { mensajeDeBase } from "@/lib/errores";
import { normalizarRecibo } from "@/lib/recibo-respuesta";
import { contenidoRecibo, type DatosRecibo } from "@/lib/recibos";
import { crearClienteServidor } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Recibo · TrakRoad" };
export const dynamic = "force-dynamic";

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * El recibo dentro de la app, con «Volver a Cobros». Abrir el PDF suelto en la app instalada deja a
 * la persona sin forma de volver (el iPhone no muestra barra ni botón atrás): acá lo ve, lo manda
 * por WhatsApp y, solo si lo pide, comparte o guarda el PDF. Los renglones salen de
 * contenidoRecibo, los mismos del PDF: lo que se ve es lo que recibe el cliente.
 */
export default async function VerRecibo({ params }: PageProps<"/cobros/pagos/[id]/ver">) {
  await exigirApp();
  const { id } = await params;
  if (!ES_UUID.test(id)) notFound();
  const supabase = await crearClienteServidor();
  // Igual que el PDF: lo emite si todavía no tiene número (después, siempre el mismo). RLS: solo pagos de la empresa.
  const emitido = await supabase.rpc("emitir_recibo", { p_pago_id: id });
  const token = (emitido.data as { token?: string } | null)?.token;
  const { data, error } = token ? await supabase.rpc("recibo_publico", { p_token: token }) : { data: null, error: null };
  if (error) console.error("[recibo en la app]", error.message);
  const c = data ? contenidoRecibo(normalizarRecibo(data as DatosRecibo)) : null;

  return (
    <div className="flex flex-col gap-4 lg:max-w-2xl">
      <LinkVolver href="/cobros">Volver a Cobros</LinkVolver>
      {!c ? (
        <p role="alert" className="rounded-2xl bg-white p-5 text-base text-slate-700 shadow-sm">
          {emitido.error ? mensajeDeBase(emitido.error) : "No pudimos armar el recibo. Probá de nuevo en un rato."}
        </p>
      ) : (
        <>
          <article aria-label={c.titulo} className="relative flex flex-col gap-4 overflow-hidden rounded-2xl bg-white p-5 shadow-sm">
            {c.anulado && <p className="rounded-lg bg-red-50 px-3 py-2 text-base font-semibold text-red-800">{c.anulado}</p>}
            <header className="flex flex-col gap-1">
              <p className="text-lg font-bold break-words">{c.empresa}</p>
              {c.cuit && <p className="text-sm text-slate-600">{c.cuit}</p>}
              <h1 className="mt-2 text-xl font-bold text-primario">{c.titulo}</h1>
              <p className="text-sm text-slate-600">{c.fecha}</p>
            </header>
            <p className="text-base break-words">{c.frase}</p>
            <section className="flex flex-col gap-1">
              {c.aplicaciones.length > 0 && <h2 className="text-base font-semibold">Corresponde a</h2>}
              <dl className="flex flex-col divide-y divide-slate-100">
                {[...c.aplicaciones, ...(c.aFavor ? [c.aFavor] : [])].map((a, i) => (
                  <div key={i} className="flex items-baseline justify-between gap-3 py-2">
                    <dt className="min-w-0 text-base break-words">{a.texto}</dt>
                    <dd className="shrink-0 text-base tabular-nums">{a.monto}</dd>
                  </div>
                ))}
                <div className="flex items-baseline justify-between gap-3 border-t-2 border-slate-300 py-2">
                  <dt className="text-base font-bold">{c.total.texto}</dt>
                  <dd className="shrink-0 text-lg font-bold tabular-nums">{c.total.monto}</dd>
                </div>
              </dl>
            </section>
            <p className="text-sm font-semibold text-slate-600">{c.pie}</p>
          </article>
          {!c.anulado && <BotonRecibo pagoId={id} enPantallaRecibo />}
        </>
      )}
    </div>
  );
}
