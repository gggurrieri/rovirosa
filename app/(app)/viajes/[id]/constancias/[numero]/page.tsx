import { exigirApp } from "@/lib/guardia";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BotonPDF } from "@/components/entrega/BotonPDF";
import { LinkVolver } from "@/components/ui";
import { type DatosConstancia, formatearDNI, horaConstancia } from "@/lib/constancias";
import { codigoViaje, formatearFecha } from "@/lib/formato";
import { textoIdentificacionConstancia } from "@/lib/identificacion-auto";
import { crearClienteAnonimo } from "@/lib/supabase/anonimo";
import { crearClienteServidor } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Constancia de entrega · TrakRoad" };
export const dynamic = "force-dynamic";

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * La constancia dentro de la app, con "Volver al viaje". Abrir el PDF suelto en la app instalada
 * deja a la persona sin forma de volver; acá lo ve y, si lo necesita, lo comparte o lo guarda.
 */
export default async function VerConstancia({ params }: PageProps<"/viajes/[id]/constancias/[numero]">) {
  await exigirApp();
  const { id, numero } = await params;
  if (!ES_UUID.test(id) || !/^\d{1,9}$/.test(numero)) notFound();
  const supabase = await crearClienteServidor();
  // RLS: solo constancias de la empresa de quien mira
  const [{ data: fila, error }, { data: viaje }] = await Promise.all([
    supabase.from("constancias").select("numero, token").eq("viaje_id", id).eq("numero", Number(numero)).maybeSingle(),
    supabase.from("viajes").select("numero").eq("id", id).maybeSingle(),
  ]);
  if (error) console.error("[constancia en la app]", error.message);
  if (!fila) notFound();
  const viajeNumero = viaje?.numero;
  const { data } = await crearClienteAnonimo().rpc("constancia_publica", { p_token: fila.token });
  const d = data as DatosConstancia | null;

  return (
    <div className="flex flex-col gap-4 lg:max-w-2xl">
      <LinkVolver href={`/viajes/${id}`}>Volver al viaje{viajeNumero ? ` ${codigoViaje(Number(viajeNumero))}` : ""}</LinkVolver>
      {!d ? (
        <p className="rounded-2xl bg-superficie p-5 text-base text-tinta-2 shadow-sm">
          El link de esta constancia venció o se anuló. Renovalo desde el viaje para verla y mandarla.
        </p>
      ) : (
        <>
          <article aria-label={`Constancia de entrega N° ${d.numero}`} className="relative flex flex-col gap-4 overflow-hidden rounded-2xl bg-superficie p-5 shadow-sm">
            {d.anulada && (
              <p className="rounded-lg bg-peligro-suave px-3 py-2 text-base font-semibold text-peligro-fuerte">Constancia ANULADA</p>
            )}
            <header className="flex flex-col gap-1">
              <p className="text-lg font-bold break-words">{d.empresa}</p>
              {d.cuit && <p className="text-sm text-tinta-3">CUIT {d.cuit}</p>}
              <h1 className="mt-2 text-xl font-bold text-primario">Constancia de entrega N° {d.numero}</h1>
              <p className="text-sm text-tinta-3">
                {formatearFecha(d.fecha)} a las {horaConstancia(d.entregado_en)} hs
              </p>
            </header>
            <section className="flex flex-col gap-1 text-base break-words">
              <p>
                Viaje {codigoViaje(d.viaje)}: {d.origen} → {d.destino}
              </p>
              <p className="text-sm text-tinta-3">
                Unidad: {d.unidad ?? "-"} · Chofer: {d.chofer ?? "-"}
              </p>
              <p>Cliente: {d.cliente}</p>
            </section>
            <section className="flex flex-col gap-1">
              <h2 className="text-base font-semibold">{d.autos.length === 1 ? "Vehículo entregado" : `Vehículos entregados (${d.autos.length})`}</h2>
              <ul className="flex flex-col gap-2">
                {d.autos.map((a, i) => {
                  const extra = textoIdentificacionConstancia(a.dominio, a.vin);
                  return (
                    <li key={i} className="text-base break-words">
                      {a.vehiculo ?? "Auto"}
                      {extra ? ` (${extra})` : ""}
                      <span className="block text-sm text-tinta-3">Entregado en: {a.entrega}</span>
                    </li>
                  );
                })}
              </ul>
            </section>
            <section className="flex flex-col gap-1">
              <h2 className="text-base font-semibold">Recibió conforme</h2>
              <p className="text-base break-words">
                {d.receptor_nombre} · DNI {formatearDNI(d.receptor_dni)}
              </p>
              {d.observaciones && <p className="text-sm whitespace-pre-line text-tinta-2">Observaciones: {d.observaciones}</p>}
              {/* eslint-disable-next-line @next/next/no-img-element -- la firma es una imagen en base64 */}
              <img src={d.firma} alt={`Firma de ${d.receptor_nombre}`} className="mt-2 max-h-32 w-full max-w-72 border-b border-borde-campo object-contain object-left" />
              <p className="text-sm text-tinta-3">Firma de {d.receptor_nombre}</p>
            </section>
          </article>
          <BotonPDF token={fila.token} numero={d.numero} ancho tamano="accion">
            📄 Compartir o guardar el PDF
          </BotonPDF>
          {/* Compartir el PDF no se anota: el aviso de «sin mandar» sigue hasta que se use «Mandar» */}
          <p className="text-sm text-tinta-3">Compartir el PDF no la marca como mandada: para eso usá «Mandar por WhatsApp» o «Mandar por mail» en el viaje.</p>
        </>
      )}
    </div>
  );
}
