import { misFunciones } from "@/lib/datos-funciones";
import { exigirApp } from "@/lib/guardia";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BotonRecordar } from "@/components/BotonRecordar";
import { BotonYaLlame } from "@/components/BotonYaLlame";
import { ChipEtapa } from "@/components/Cobranza";
import { ChipEstado } from "@/components/ChipEstado";
import { Montos } from "@/components/Montos";
import { textoHecho } from "@/lib/cobranza";
import { obtenerFichaCliente } from "@/lib/datos-clientes";
import { obtenerCobranzaCliente } from "@/lib/datos-cobranza";
import { codigoViaje, formatearFecha, formatearPlata } from "@/lib/formato";
import { mostrarWhatsApp } from "@/lib/cliente-nuevo";
import { haceCuanto } from "@/lib/recordatorio";
import { tieneMonto } from "@/lib/tablero";
import { obtenerEstadoSeguimiento } from "@/lib/datos-seguimiento";
import { LinkNuevoSeguimiento } from "@/components/seguimiento/LinkNuevoSeguimiento";
import { MandarSeguimiento } from "@/components/seguimiento/MandarSeguimiento";
import { claseBoton } from "@/components/ui";
import { FormularioCliente } from "./FormularioCliente";

export const metadata: Metadata = { title: "Cliente · TrakRoad" };

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COBRO: Record<string, string> = { pendiente: "Pendiente", parcial: "Parcial", pagado: "Pagado", cancelado: "Cancelado" };

export default async function FichaCliente({ params, searchParams }: PageProps<"/clientes/[id]">) {
  await exigirApp();
  const { id } = await params;
  const { guardado, creado } = await searchParams;
  if (!ES_UUID.test(id)) notFound();
  const [ficha, cobranza, funciones, seguimiento] = await Promise.all([obtenerFichaCliente(id), obtenerCobranzaCliente(id), misFunciones(), obtenerEstadoSeguimiento(id)]);
  if (!ficha) notFound();
  const { cliente: c, autos, pagos, recordatorios } = ficha;
  const vehiculos = [...new Set(autos.map((a) => a.vehiculo).filter(Boolean))];

  return (
    <div className="flex flex-col gap-5 lg:max-w-4xl">
      <Link href="/clientes" className="inline-flex min-h-toque items-center self-start text-base font-medium text-primario">
        ← Clientes
      </Link>
      {creado && (
        <p role="status" className="rounded-xl bg-exito-suave px-4 py-3 text-base font-medium text-exito-tinta">
          ✅ Cliente creado. Ya lo podés elegir al cargar un viaje.
        </p>
      )}
      {guardado && (
        <p role="status" className="rounded-xl bg-exito-suave px-4 py-3 text-base font-medium text-exito-tinta">
          ✅ Datos del cliente guardados.
        </p>
      )}

      <section className="rounded-2xl bg-superficie p-5 shadow-sm">
        <h1 className="text-2xl font-bold break-words">
          {c.nombre} {!c.activo && <span className="text-base font-normal text-tinta-3">(inactivo)</span>}
        </h1>
        <p className="mt-1 text-base text-tinta-3">{[c.ciudad, c.whatsapp && `WhatsApp ${mostrarWhatsApp(c.whatsapp)}`].filter(Boolean).join(" · ") || "Sin datos de contacto"}</p>
        {/* En el celular «Debe» va solo en su renglón: un monto grande no entra en un tercio de pantalla. */}
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
          <div className="col-span-2 min-w-0 sm:col-span-1">
            <dt className="text-tinta-3">Debe</dt>
            <dd className="text-2xl font-bold tabular-nums sm:text-lg">
              <Montos montos={c.saldo} />
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-tinta-3">Vencido</dt>
            <dd className={`text-lg font-bold tabular-nums ${tieneMonto(c.vencido) ? "text-peligro" : ""}`}>
              <Montos montos={c.vencido} />
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-tinta-3">A favor</dt>
            <dd className="text-lg font-bold tabular-nums">
              <Montos montos={c.aFavor} />
            </dd>
          </div>
        </dl>
        {cobranza?.pendiente && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-tinta-2">
            <span>Toca:</span>
            <ChipEtapa etapa={cobranza.etapa} />
            <span className="text-tinta-3">(debe desde hace {cobranza.dias} días)</span>
            {cobranza.etapa === 3 && <BotonYaLlame clienteId={c.id} />}
          </div>
        )}
        {cobranza && cobranza.etapa_hecha > 0 && cobranza.ultimo_en && (
          <p className="mt-2 text-sm text-tinta-3">
            {textoHecho(cobranza.etapa_hecha)} {haceCuanto(cobranza.ultimo_en)}.
          </p>
        )}
        {!(cobranza && cobranza.etapa_hecha > 0) && c.ultimoRecordatorio && (
          <p className="mt-3 text-sm text-tinta-3">Último recordatorio: {haceCuanto(c.ultimoRecordatorio)}</p>
        )}
        <div className="mt-4 flex flex-col gap-2 lg:flex-row lg:flex-wrap lg:items-start">
          {tieneMonto(c.saldo) && (
            <>
              {funciones.has("recordatorios") && (
                <div className="lg:w-72">
                  <BotonRecordar clienteId={c.id} grande />
                </div>
              )}
              <Link href={`/cobros/nuevo?cliente=${c.id}`} className={claseBoton({ variante: "secundario" })}>
                Registrar pago
              </Link>
            </>
          )}
          {tieneMonto(c.aFavor) && (
            <Link href={`/cobros/usar?cliente=${c.id}`} className={claseBoton({ variante: "secundario" })}>
              Usar saldo a favor
            </Link>
          )}
          {/* El seguimiento no depende de la deuda: siempre, salvo cliente desactivado (la base no lo deja mandar) */}
          {c.activo && <MandarSeguimiento clienteId={c.id} whatsapp={c.whatsapp} />}
        </div>
        {c.activo && seguimiento?.vigente && (
          <div className="mt-1">
            <LinkNuevoSeguimiento clienteId={c.id} cliente={c.nombre} />
          </div>
        )}
      </section>

      <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Viajes ({autos.length} {autos.length === 1 ? "auto" : "autos"})</h2>
          {autos.length === 0 ? (
            <p className="rounded-2xl bg-superficie p-4 text-base text-tinta-3 shadow-sm">Todavía no tiene viajes.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {autos.map((a) => (
                <li key={a.item_id}>
                  <Link href={`/viajes/${a.viaje_id}`} className="block rounded-2xl bg-superficie p-4 shadow-sm active:bg-superficie-2">
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-sm text-tinta-3">
                        <span className="font-semibold text-tinta-2">{codigoViaje(a.viaje_numero)}</span> · {formatearFecha(a.fecha_salida)}
                      </p>
                      <ChipEstado estado={a.estado_viaje} />
                    </div>
                    <p className="mt-1 text-base font-semibold break-words">
                      {a.origen} → {a.destino}
                    </p>
                    <p className="text-sm text-tinta-3">
                      {a.vehiculo ?? "Auto"} · {formatearPlata(a.precio_centavos, a.moneda)} ·{" "}
                      <span className={a.vencido ? "font-semibold text-peligro" : ""}>
                        {a.vencido ? "Vencido" : COBRO[a.estado_cobro]}
                        {a.saldo_centavos > 0 && a.estado_cobro !== "cancelado" && `: debe ${formatearPlata(a.saldo_centavos, a.moneda)}`}
                      </span>
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="flex flex-col gap-5">
          <section className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold">Pagos ({pagos.length})</h2>
            {pagos.length === 0 ? (
              <p className="rounded-2xl bg-superficie p-4 text-base text-tinta-3 shadow-sm">Todavía no hay pagos.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-borde-suave rounded-2xl bg-superficie px-4 shadow-sm">
                {pagos.map((p) => (
                  <li key={p.id} className="flex items-baseline justify-between gap-3 py-3 text-base">
                    <span>{formatearFecha(p.fecha)}</span>
                    <span className={`tabular-nums ${p.anulado_en ? "text-tinta-3 line-through" : "font-semibold"}`}>{formatearPlata(p.monto_centavos, p.moneda)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {recordatorios.length > 0 && (
            <section className="flex flex-col gap-3">
              <h2 className="text-lg font-semibold">Recordatorios</h2>
              <ul className="flex flex-col divide-y divide-borde-suave rounded-2xl bg-superficie px-4 shadow-sm">
                {recordatorios.map((r) => (
                  <li key={r.id} className="flex items-baseline justify-between gap-3 py-3 text-sm">
                    <span>
                      {haceCuanto(r.enviado_en)} · {r.canal === "llamada" ? "📞 llamada" : r.etapa === 2 ? "2.º recordatorio" : "1.er recordatorio"}
                    </span>
                    <span className="text-tinta-3 tabular-nums">
                      debía <Montos montos={{ ...(r.saldo_ars ? { ARS: r.saldo_ars } : {}), ...(r.saldo_usd ? { USD: r.saldo_usd } : {}) }} />
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {vehiculos.length > 0 && <p className="text-sm text-tinta-3">Autos que trajo: {vehiculos.join(", ")}.</p>}
        </div>
      </div>

      <FormularioCliente cliente={c} />
    </div>
  );
}
