import { misFunciones } from "@/lib/datos-funciones";
import { Tour } from "@/components/tour/Tour";
import { exigirApp } from "@/lib/guardia";
import type { Metadata } from "next";
import Link from "next/link";
import { BotonRecibo } from "@/components/BotonRecibo";
import { BotonRecordar } from "@/components/BotonRecordar";
import { ChipEtapa } from "@/components/Cobranza";
import { MenuMas } from "@/components/MenuMas";
import { Montos } from "@/components/Montos";
import { Aviso, Boton, EstadoVacio } from "@/components/ui";
import { agruparPendientes } from "@/lib/cobranza";
import { type PestanaCobros, vistaQuienDebe } from "@/lib/cobros";
import { obtenerCobranza } from "@/lib/datos-cobranza";
import {
  obtenerSaldosClientes,
  obtenerUltimosPagos,
  type Pago,
} from "@/lib/datos-cobros";
import { formatearFecha, formatearPlata } from "@/lib/formato";

export const metadata: Metadata = { title: "Cobros · TrakRoad" };

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const tieneMonto = (m: Record<string, number | undefined>) =>
  Object.values(m).some((v) => (v ?? 0) > 0);

export default async function Cobros({ searchParams }: PageProps<"/cobros">) {
  await exigirApp();
  const { registrado, anulado, comprobante, usado, ver, completo } = await searchParams;
  const [clientes, pagos, cobranza, funciones] = await Promise.all([
    obtenerSaldosClientes(),
    obtenerUltimosPagos(),
    obtenerCobranza(),
    misFunciones(),
  ]);
  const vista = vistaQuienDebe(clientes, ver, completo);
  const { recordar, llamar } = funciones.has("recordatorios") ? agruparPendientes(cobranza) : { recordar: [], llamar: [] };
  const etapaPendiente = new Map([...recordar, ...llamar].map((f) => [f.cliente_id, f.etapa]));

  return (
    <div className="flex flex-col gap-6">
      {/* Celular: título y debajo el botón a lo ancho. Computadora: el botón a la derecha del título. */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-2xl font-bold">Cobros</h1>
          <Tour id="cobros" />
        </div>
        <Boton href="/cobros/nuevo" tamano="accion" className="lg:w-64" data-tour="registrar-pago">
          Registrar pago
        </Boton>
      </div>

      {registrado && (
        <div className="flex flex-col gap-3 rounded-tarjeta bg-superficie p-4 shadow-tarjeta lg:max-w-md">
          <Aviso>Pago registrado. Los saldos ya están actualizados.</Aviso>
          {typeof registrado === "string" && ES_UUID.test(registrado) && <BotonRecibo pagoId={registrado} grande />}
        </div>
      )}
      {anulado && (
        <Aviso>Pago anulado. Los saldos volvieron a como estaban.</Aviso>
      )}
      {comprobante && <Aviso>Comprobante agregado al pago.</Aviso>}
      {usado && <Aviso>Saldo a favor aplicado. Los saldos ya están actualizados.</Aviso>}

      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-8">
        <section className="flex flex-col gap-3" data-tour="quien-debe">
          <h2 className="text-lg font-semibold">Quién me debe</h2>
          {clientes.length === 0 ? (
            <EstadoVacio icono="🎉" texto="Nadie te debe nada." />
          ) : (
            <>
              <Pestanas pestana={vista.pestana} cantidad={vista.cantidad} />
              <ul className="flex flex-col gap-3">
                {vista.lista.map((c) => {
                  const conVencido = tieneMonto(c.vencido);
                  return (
                    <li
                      key={c.cliente_id}
                      className={`overflow-hidden rounded-2xl bg-white shadow-sm ${conVencido ? "border-l-4 border-red-600" : ""}`}
                    >
                      {/* Toda la tarjeta registra el pago; Recordar y Ficha van abajo, dentro de la misma tarjeta. */}
                      <Link href={`/cobros/nuevo?cliente=${c.cliente_id}`} className="block p-4 pb-3 active:bg-slate-50">
                        <div className="flex items-start justify-between gap-3">
                          <p className="min-w-0 text-base font-semibold break-words">
                            {c.nombre}
                          </p>
                          <p className="shrink-0 text-right text-lg font-bold tabular-nums">
                            <Montos montos={c.deuda} />
                          </p>
                        </div>
                        <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-600">
                          <span>
                            {c.autos} {c.autos === 1 ? "auto pendiente" : "autos pendientes"}
                          </span>
                          {etapaPendiente.has(c.cliente_id) && <ChipEtapa etapa={etapaPendiente.get(c.cliente_id)!} />}
                        </p>
                        {conVencido && (
                          <p className="mt-1 text-sm font-medium text-red-700">
                            Vencido: <Montos montos={c.vencido} enLinea />
                          </p>
                        )}
                        {tieneMonto(c.aFavor) && (
                          <p className="mt-1 text-sm text-amber-800">
                            A favor: <Montos montos={c.aFavor} enLinea />
                          </p>
                        )}
                        <p className="mt-2 text-sm font-medium text-sky-700">
                          Registrar pago →
                        </p>
                      </Link>
                      <div className="flex flex-wrap items-center justify-between gap-x-3 border-t border-slate-100 px-2">
                        {funciones.has("recordatorios") ? <BotonRecordar clienteId={c.cliente_id} /> : <span />}
                        <div className="flex items-center gap-3">
                          {tieneMonto(c.aFavor) && (
                            <Link href={`/cobros/usar?cliente=${c.cliente_id}`} className="flex min-h-11 items-center px-2 text-sm font-medium text-amber-800">
                              Usar saldo a favor →
                            </Link>
                          )}
                          <Link href={`/clientes/${c.cliente_id}`} className="flex min-h-11 items-center px-2 text-sm font-medium text-sky-700">
                            Ficha →
                          </Link>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
              {vista.restantes > 0 && (
                <Link
                  href={`/cobros?ver=${vista.pestana}&completo=1`}
                  className="flex min-h-toque items-center justify-center rounded-2xl border border-borde-campo bg-white px-4 text-base font-medium text-sky-700 active:bg-slate-50"
                >
                  Ver {vista.restantes === 1 ? "el cliente restante" : `los ${vista.restantes} restantes`}
                </Link>
              )}
            </>
          )}
        </section>

        <section className="flex flex-col gap-3" data-tour="ultimos-pagos">
          <h2 className="text-lg font-semibold">Últimos pagos</h2>
          {pagos.length === 0 ? (
            <EstadoVacio
              icono="💵"
              texto="Todavía no hay pagos cargados. Cuando un cliente te pague, registralo acá y se descuenta de lo que debe."
            />
          ) : (
            <ul className="flex flex-col gap-3">
              {pagos.map((p) => (
                <TarjetaPago key={p.id} pago={p} />
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

/** Vencidos / Todos. Es un link: la pestaña queda en la dirección (atrás y compartir funcionan). */
function Pestanas({ pestana, cantidad }: { pestana: PestanaCobros; cantidad: Record<PestanaCobros, number> }) {
  const opciones: [PestanaCobros, string][] = [
    ["vencidos", "Vencidos"],
    ["todos", "Todos"],
  ];
  const clase = "flex min-h-toque items-center rounded-full border px-4 text-sm font-medium tabular-nums";
  return (
    <nav aria-label="Qué clientes ver" className="flex gap-2">
      {opciones.map(([v, t]) => {
        const texto = `${t} (${cantidad[v]})`;
        if (cantidad[v] === 0) {
          return (
            <span key={v} aria-disabled="true" className={`${clase} border-borde-campo bg-slate-100 text-slate-500`}>
              {texto}
            </span>
          );
        }
        const activa = pestana === v;
        return (
          <Link
            key={v}
            href={`/cobros?ver=${v}`}
            aria-current={activa ? "page" : undefined}
            className={`${clase} ${activa ? "border-sky-700 bg-sky-50 text-sky-900" : "border-borde-campo bg-white text-slate-700 active:bg-slate-50"}`}
          >
            {texto}
          </Link>
        );
      })}
    </nav>
  );
}

function TarjetaPago({ pago }: { pago: Pago }) {
  const anulado = pago.anulado_en !== null;
  return (
    <li
      className={`rounded-2xl bg-white p-4 shadow-sm ${anulado ? "opacity-70" : ""}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-slate-600">{formatearFecha(pago.fecha)}</p>
          <p className="text-base font-semibold break-words">
            {pago.cliente_nombre}
          </p>
        </div>
        <p
          className={`shrink-0 text-lg font-bold tabular-nums ${anulado ? "text-slate-600 line-through" : ""}`}
        >
          {formatearPlata(pago.monto_centavos, pago.moneda)}
        </p>
      </div>

      {pago.aplicaciones.length > 0 && (
        <p className="mt-1 text-sm text-slate-600">
          {pago.aplicaciones
            .map(
              (a) =>
                `#${a.viaje_numero}: ${formatearPlata(a.monto_centavos, pago.moneda)}${a.desaplicado ? " (desaplicado: queda a favor)" : ""}`,
            )
            .join(" · ")}
        </p>
      )}
      {pago.a_favor_centavos > 0 && (
        <p className="mt-1 text-sm text-amber-800">
          A favor: {formatearPlata(pago.a_favor_centavos, pago.moneda)}
        </p>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1">
        {pago.comprobante_path ? (
          <a
            href={`/cobros/pagos/${pago.id}/comprobante`}
            target="_blank"
            rel="noopener"
            className="inline-flex min-h-toque items-center text-sm font-medium text-sky-700"
          >
            📎 Ver comprobante
          </a>
        ) : (
          !anulado && (
            <Link
              href={`/cobros/pagos/${pago.id}/adjuntar`}
              className="inline-flex min-h-toque items-center text-sm font-medium text-sky-700"
            >
              📎 Agregar comprobante
            </Link>
          )
        )}
        {!anulado && <BotonRecibo pagoId={pago.id} />}
        {anulado ? (
          <p className="text-sm font-medium text-red-700">
            Anulado: {pago.anulado_motivo}
          </p>
        ) : (
          <MenuMas etiqueta={`Más opciones del pago de ${pago.cliente_nombre}`} className="ml-auto">
            <Link
              href={`/cobros/pagos/${pago.id}/anular`}
              className="flex min-h-toque items-center rounded-lg px-3 text-base font-medium text-peligro hover:bg-peligro-suave"
            >
              Anular pago…
            </Link>
          </MenuMas>
        )}
      </div>
    </li>
  );
}

