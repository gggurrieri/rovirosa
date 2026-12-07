import { exigirApp } from "@/lib/guardia";
import Link from "next/link";
import { BotonAccionRapida } from "@/components/BotonAccionRapida";
import { BotonRecordar } from "@/components/BotonRecordar";
import { type FilaCobranza, agruparPendientes, linkLlamada, nombreEtapa } from "@/lib/cobranza";
import { obtenerItemsSaldo } from "@/lib/datos";
import { obtenerCobranza } from "@/lib/datos-cobranza";
import { obtenerViajesHoy } from "@/lib/datos-hoy";
import { formatearFecha, formatearPlata, hoyEnArgentina, type Moneda } from "@/lib/formato";
import { clasificarViajesHoy, puedeEmpezar, type ViajeHoy } from "@/lib/hoy";
import { type Montos, resumenCobros } from "@/lib/tablero";
import { Guilloche } from "../Guilloche";
import { IconoFirma, IconoFlecha, IconoMensaje, IconoTelefono } from "../Iconos";

// Muestra de diseño "Billete" de Inicio: la plata primero. Mismos datos y acciones que Inicio.

const sinCorte = (t: string) => t.replace(" ", " ");
const plata = (centavos: number, moneda: Moneda = "ARS") => sinCorte(formatearPlata(centavos, moneda));
const tiene = (m: Montos) => Object.values(m).some((v) => (v ?? 0) > 0);

const BOTON = "flex h-14 w-full items-center justify-center gap-2 rounded-xl text-lg font-semibold text-white disabled:opacity-60";
const BOTON_ACCION = `${BOTON} bg-[var(--b-accion)] active:bg-[var(--b-accion-fuerte)] hover:bg-[var(--b-accion-fuerte)]`;
const BOTON_TINTA = `${BOTON} bg-[var(--b-tinta)] active:bg-[var(--b-texto)] hover:bg-[var(--b-texto)]`;
const LINK_CHICO = "inline-flex min-h-11 items-center gap-1.5 text-base font-semibold text-[var(--b-accion)] hover:underline disabled:opacity-60";

export default async function MuestraInicio() {
  await exigirApp();
  const hoy = hoyEnArgentina();
  const [items, viajes, cobranza] = await Promise.all([obtenerItemsSaldo(), obtenerViajesHoy(hoy), obtenerCobranza()]);
  const { porCobrar, vencido } = resumenCobros(items);
  const { recordar, llamar } = agruparPendientes(cobranza);
  const pendientes = [...llamar, ...recordar];
  const [primero, ...resto] = pendientes;
  const atrasados = cobranza.filter((f) => f.etapa >= 1 && tiene(f.saldo));
  const masAtrasado = atrasados.reduce((max, f) => Math.max(max, f.dias), 0);
  const { atrasados: sinSalir, enCurso, proximos } = clasificarViajesHoy(viajes, hoy);
  const enRuta = [...sinSalir, ...enCurso];

  return (
    <div className="flex flex-col gap-7 lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-start lg:gap-10">
      <h1 className="sr-only">Inicio</h1>

      <div className="contents lg:flex lg:flex-col lg:gap-8">
        {/* El billete: lo vencido a recuperar */}
        <section aria-label="Vencido a recuperar" className="aparece @container relative order-1 overflow-hidden rounded-2xl bg-[var(--b-velo)] lg:order-none">
          <Guilloche className="absolute inset-x-0 top-0 h-24 w-full text-[var(--b-accion)] opacity-25 lg:h-32" />
          <div className="relative flex flex-col gap-4 p-5 lg:p-7">
            <Link href="/cobros?ver=vencidos" className="group mt-16 flex flex-col gap-1 lg:mt-24">
              {tiene(vencido) ? (
                <>
                  <span className="denominacion text-[clamp(2rem,11.5cqi,4.5rem)] text-[var(--b-sello)]">{plata(vencido.ARS ?? 0)}</span>
                  {vencido.USD ? <span className="denominacion text-2xl text-[var(--b-sello)]">+ {plata(vencido.USD, "USD")}</span> : null}
                  <span className="text-lg font-semibold group-hover:underline">vencidos para recuperar</span>
                </>
              ) : (
                <>
                  <span className="denominacion text-[clamp(2rem,11.5cqi,4.5rem)]">{plata(0)}</span>
                  <span className="text-lg font-semibold">vencidos: estás al día</span>
                </>
              )}
            </Link>
            <dl className="grid grid-cols-2 gap-3 border-t border-dashed border-[var(--b-accion)]/40 pt-4 text-[var(--b-texto-2)]">
              <div className="min-w-0">
                <dt className="text-sm">Clientes atrasados</dt>
                <dd className="ancho text-xl font-semibold text-[var(--b-texto)]">
                  {atrasados.length}
                  {masAtrasado > 0 && <span className="text-base font-normal text-[var(--b-texto-2)]"> · hasta {masAtrasado} días</span>}
                </dd>
              </div>
              <div className="min-w-0 text-right">
                <dt className="text-sm">Por cobrar en total</dt>
                <dd className="ancho text-xl font-semibold text-[var(--b-texto)]">
                  <Link href="/cobros?ver=todos" className="hover:underline">
                    {plata(porCobrar.ARS ?? 0)}
                  </Link>
                </dd>
              </div>
            </dl>
          </div>
        </section>

        {/* A quién llamar primero: un solo botón principal en la pantalla */}
        <section aria-labelledby="t-primero" className="order-2 flex flex-col gap-3 lg:order-none">
          <h2 id="t-primero" className="ancho text-xl font-semibold">
            Reclamar primero
          </h2>
          {primero ? (
            <Primero f={primero} />
          ) : (
            <p className="rounded-2xl border border-[var(--b-linea)] bg-[var(--b-superficie)] p-5 text-base text-[var(--b-texto-2)]">
              Nadie para reclamar hoy. Cuando alguien se atrase, aparece acá con su mensaje listo.
            </p>
          )}
        </section>

        {resto.length > 0 && (
          <section aria-labelledby="t-resto" className="order-4 flex flex-col gap-2 lg:order-none">
            <h2 id="t-resto" className="ancho text-xl font-semibold">
              También deben
            </h2>
            <ul className="divide-y divide-[var(--b-linea)] rounded-2xl border border-[var(--b-linea)] bg-[var(--b-superficie)]">
              {resto.slice(0, 4).map((f) => (
                <FilaDeuda key={f.cliente_id} f={f} />
              ))}
            </ul>
            <Link href="/cobros?ver=vencidos" className={`${LINK_CHICO} self-start`}>
              Ver todos en Cobros <IconoFlecha className="h-5 w-5" />
            </Link>
          </section>
        )}
      </div>

      <div className="contents lg:flex lg:flex-col lg:gap-8">
        <section aria-labelledby="t-ruta" className="order-3 flex flex-col gap-3 lg:order-none">
          <h2 id="t-ruta" className="ancho text-xl font-semibold">
            En la ruta
          </h2>
          {enRuta.length === 0 ? (
            <p className="rounded-2xl border border-[var(--b-linea)] bg-[var(--b-superficie)] p-5 text-base text-[var(--b-texto-2)]">Ningún viaje en la ruta.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {enRuta.map((v) => (
                <Viaje key={v.id} v={v} hoy={hoy} />
              ))}
            </ul>
          )}
        </section>

        {proximos.length > 0 && (
          <section aria-labelledby="t-proximos" className="order-5 flex flex-col gap-2 lg:order-none">
            <h2 id="t-proximos" className="ancho text-xl font-semibold">
              Próximos 7 días
            </h2>
            <ul className="divide-y divide-[var(--b-linea)] rounded-2xl border border-[var(--b-linea)] bg-[var(--b-superficie)]">
              {proximos.map((v) => (
                <li key={v.id}>
                  <Link href={`/viajes/${v.id}`} className="flex items-center gap-4 px-4 py-3 hover:bg-[var(--b-papel)]">
                    <span className="ancho w-14 shrink-0 text-base font-semibold">{formatearFecha(v.fecha_salida).slice(0, 5)}</span>
                    <span className="min-w-0">
                      <span className="block text-base font-semibold break-words">
                        {v.origen} → {v.destino}
                      </span>
                      <span className="block text-sm text-[var(--b-texto-2)]">{detalle(v)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <Link href="/metricas" className={`${LINK_CHICO} order-6 self-start lg:order-none`}>
          Resultados del mes en Métricas <IconoFlecha className="h-5 w-5" />
        </Link>
      </div>
    </div>
  );
}

function Primero({ f }: { f: FilaCobranza }) {
  const tel = f.etapa === 3 ? linkLlamada(f.whatsapp) : null;
  return (
    <div className="aparece flex flex-col gap-4 rounded-2xl border border-[var(--b-linea)] bg-[var(--b-superficie)] p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <Link href={`/clientes/${f.cliente_id}`} className="text-lg font-semibold break-words hover:underline">
            {f.nombre}
          </Link>
          <p className="ancho mt-1 text-xl font-semibold text-[var(--b-sello)]">{plata(f.saldo.ARS ?? 0)}</p>
          <p className="mt-1 text-sm text-[var(--b-texto-2)]">Toca: {nombreEtapa(f.etapa).toLowerCase()}</p>
        </div>
        <p className="shrink-0 text-right">
          <span className="denominacion block text-[2.75rem]">{f.dias}</span>
          <span className="text-sm text-[var(--b-texto-2)]">días de atraso</span>
        </p>
      </div>
      {f.etapa === 3 ? (
        tel ? (
          <a href={tel} className={BOTON_ACCION}>
            <IconoTelefono /> Llamar
          </a>
        ) : (
          <Link href={`/clientes/${f.cliente_id}#contacto`} className={BOTON_ACCION}>
            Cargar el teléfono para llamar
          </Link>
        )
      ) : (
        <BotonRecordar
          clienteId={f.cliente_id}
          clase={BOTON_ACCION}
          contenido={
            <>
              <IconoMensaje /> Recordar por WhatsApp
            </>
          }
        />
      )}
    </div>
  );
}

function FilaDeuda({ f }: { f: FilaCobranza }) {
  const tel = f.etapa === 3 ? linkLlamada(f.whatsapp) : null;
  return (
    <li className="flex items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0">
        <Link href={`/clientes/${f.cliente_id}`} className="block text-base font-semibold break-words hover:underline">
          {f.nombre}
        </Link>
        <p className="text-sm text-[var(--b-texto-2)]">
          <span className="ancho font-semibold text-[var(--b-sello)]">{plata(f.saldo.ARS ?? 0)}</span> · {f.dias} días
        </p>
      </div>
      {f.etapa === 3 ? (
        tel ? (
          <a href={tel} className={LINK_CHICO}>
            <IconoTelefono className="h-5 w-5" /> Llamar
          </a>
        ) : null
      ) : (
        <BotonRecordar
          clienteId={f.cliente_id}
          clase={LINK_CHICO}
          contenido={
            <>
              <IconoMensaje className="h-5 w-5" /> Recordar
            </>
          }
        />
      )}
    </li>
  );
}

const detalle = (v: ViajeHoy) =>
  [v.unidad, v.chofer, v.entregados > 0 ? `${v.entregados} de ${v.autos} entregados` : `${v.autos} ${v.autos === 1 ? "auto" : "autos"}`]
    .filter(Boolean)
    .join(" · ");

function Viaje({ v, hoy }: { v: ViajeHoy; hoy: string }) {
  const atrasado = (v.estado === "programado" || v.estado === "reprogramado") && v.fecha_salida < hoy;
  const comun = { viajeId: v.id, numero: v.numero, desde: v.estado, mes: null };
  return (
    <li className="flex flex-col gap-3 rounded-2xl border border-[var(--b-linea)] bg-[var(--b-superficie)] p-5">
      <Link href={`/viajes/${v.id}`} className="block">
        <p className="text-sm text-[var(--b-texto-2)]">
          <span className="ancho font-semibold text-[var(--b-texto)]">#{v.numero}</span> · {v.fecha_salida === hoy ? "hoy" : formatearFecha(v.fecha_salida)}
          {atrasado && <span className="font-semibold text-[var(--b-ambar)]"> · debía salir y no empezó</span>}
        </p>
        <p className="ancho mt-1 text-xl font-semibold break-words">
          {v.origen} → {v.destino}
        </p>
        <p className="text-sm text-[var(--b-texto-2)]">{detalle(v)}</p>
      </Link>
      {v.estado === "en_viaje" ? (
        <Link href={`/viajes/${v.id}/entregar`} className={BOTON_TINTA}>
          <IconoFirma /> Entregar con firma
        </Link>
      ) : v.estado === "en_retiro" || puedeEmpezar(v, hoy) ? (
        <BotonAccionRapida {...comun} hacia="en_viaje" texto="Empezó el viaje" clase={BOTON_TINTA} />
      ) : null}
    </li>
  );
}
