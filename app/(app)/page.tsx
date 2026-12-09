import { exigirApp } from "@/lib/guardia";
import { PedidosAsistente } from "@/components/asistente/PedidosAsistente";
import { soyAdminPlataforma } from "@/lib/datos-plataforma";
import Link from "next/link";
import { BotonAccionRapida } from "@/components/BotonAccionRapida";
import { ListaParaLlamar, ListaParaReclamar, TituloSeccion } from "@/components/Cobranza";
import { Montos } from "@/components/Montos";
import { Boton } from "@/components/ui";
import { type Alerta, alertasRepetidas, formatearDesvio } from "@/lib/combustible";
import { obtenerItemsSaldo, obtenerSesion } from "@/lib/datos";
import { combustibleDeViajes, umbralesCombustible } from "@/lib/datos-combustible";
import { avisosDeMantenimiento } from "@/lib/datos-mantenimiento";
import { type Aviso as AvisoMantenimiento, cuandoToca } from "@/lib/mantenimiento";
import { agruparPendientes } from "@/lib/cobranza";
import { obtenerCobranza } from "@/lib/datos-cobranza";
import { obtenerResultados, obtenerViajesHoy } from "@/lib/datos-hoy";
import { formatearFecha, hoyEnArgentina, sumarDias } from "@/lib/formato";
import {
  clasificarViajesHoy,
  esMesFuturo,
  type Mes,
  mesAnterior,
  mesATexto,
  mesDe,
  mesDesdeTexto,
  mesSiguiente,
  nombreMes,
  puedeEmpezar,
  type ViajeHoy,
} from "@/lib/hoy";
import { resumenCobros, type Montos as TipoMontos } from "@/lib/tablero";
import { NOMBRE_ESTADO, type EstadoViaje } from "@/lib/viajes";

const tieneMonto = (m: TipoMontos) =>
  Object.values(m).some((v) => (v ?? 0) > 0);

export default async function Inicio({ searchParams }: PageProps<"/">) {
  await exigirApp();
  const sp = await searchParams;
  const hoy = hoyEnArgentina();
  const pedido = mesDesdeTexto(sp.mes);
  const mes: Mes = pedido && !esMesFuturo(pedido, hoy) ? pedido : mesDe(hoy);
  const mesTexto = pedido ? mesATexto(mes) : null;

  const [{ perfil }, soporte] = await Promise.all([obtenerSesion(), soyAdminPlataforma()]);
  const esDueno = perfil?.rol === "dueno";
  const [resultados, items, viajes, cobranza, alertasCombustible, avisosMant] = await Promise.all([
    obtenerResultados(mes),
    obtenerItemsSaldo(),
    obtenerViajesHoy(hoy),
    obtenerCobranza(),
    // Combustible de más en 2 viajes seguidos (últimos 90 días): solo para el dueño
    esDueno
      ? Promise.all([combustibleDeViajes({ desde: sumarDias(hoy, -90), hasta: hoy }), umbralesCombustible()]).then(([v, u]) => alertasRepetidas(v, u))
      : Promise.resolve([] as Alerta[]),
    // Mantenimiento vencido o por vencer: solo para el dueño
    esDueno ? avisosDeMantenimiento(hoy) : Promise.resolve([] as AvisoMantenimiento[]),
  ]);
  // Cobranza escalonada: los recordatorios que tocan hoy (los 3 más atrasados) y las llamadas del dueño.
  const { recordar, llamar } = agruparPendientes(cobranza);
  const { porCobrar, vencido } = resumenCobros(items);
  const { atrasados, enCurso, proximos } = clasificarViajesHoy(viajes, hoy);
  const siguiente = mesSiguiente(mes);
  const mesVacio =
    resultados.viajes === 0 &&
    !tieneMonto(resultados.facturado) &&
    !tieneMonto(resultados.cobrado);

  return (
    <div className="flex flex-col gap-5 lg:grid lg:grid-cols-2 lg:items-start lg:gap-8">
      <div className="empty:hidden lg:col-span-2">
        <AvisoAccion sp={sp} mes={mesTexto} />
      </div>
      {/* Prototipo del asistente: lo que el dueño reservó y falta completar (solo soporte). */}
      {soporte && (
        <div className="empty:hidden lg:col-span-2">
          <PedidosAsistente compacto />
        </div>
      )}

      {/* Celular: una sola columna en este orden (order-*), con "contents" las dos columnas se
          mezclan: 1) lo que se debe, 2) atrasados y en curso (empezar o terminar un viaje sin
          bajar), 3) para reclamar y para llamar, 4) avisos de combustible y mantenimiento,
          5) el mes, 6) próximos y ¿quién está libre?.
          Computadora: dos columnas como siempre (lg:order-none). */}
      {/* Columna izquierda (en la computadora): cómo va el negocio */}
      <div className="contents lg:flex lg:flex-col lg:gap-5">
        {/* Ahora: lo que se debe hoy. El monto se achica con el ancho de la tarjeta (cqi): en un
            celular angosto o con letra ancha entra igual en un renglón, sin cortar el número. */}
        <section aria-label="Lo que te deben" className="order-1 divide-y divide-slate-100 rounded-tarjeta bg-superficie shadow-tarjeta lg:order-none">
          <Link href="/cobros?ver=vencidos" className="@container flex min-w-0 flex-col px-4 pt-4 pb-3 active:bg-fondo">
            <span className="text-sm font-medium text-tinta-3">Vencido</span>
            <span
              data-monto
              className={`block text-[clamp(1.25rem,12cqi,2rem)] leading-tight font-bold wrap-anywhere tabular-nums ${tieneMonto(vencido) ? "text-peligro" : "text-tinta"}`}
            >
              <Montos montos={vencido} />
            </span>
          </Link>
          <Link href="/cobros?ver=todos" className="flex min-h-toque min-w-0 items-center justify-between gap-3 px-4 py-2 active:bg-fondo">
            <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
              <span className="text-sm font-medium text-tinta-3">Por cobrar</span>
              <span data-monto className="text-base font-semibold wrap-anywhere tabular-nums">
                <Montos montos={porCobrar} />
              </span>
            </span>
            <span className="shrink-0 text-sm font-medium text-primario">Cobros →</span>
          </Link>
        </section>


        <Link
          href="/calendario"
          className="order-6 flex min-h-14 items-center justify-between rounded-tarjeta bg-superficie px-4 py-3 text-base font-semibold shadow-tarjeta active:bg-fondo lg:hidden"
        >
          <span>¿Quién está libre?</span>
          <span className="text-sm font-medium text-primario">Unidades por día →</span>
        </Link>

        <ListaParaReclamar filas={recordar.slice(0, 3)} total={recordar.length} clase="order-3 lg:order-none" />
        <ListaParaLlamar filas={llamar.slice(0, 3)} total={llamar.length} clase="order-3 lg:order-none" />

        <AlertasCombustible alertas={alertasCombustible} />
        <AvisosMantenimiento avisos={avisosMant} />

        {/* Resultados del mes */}
        <section
          className="order-5 rounded-tarjeta bg-superficie p-4 shadow-tarjeta lg:order-none"
          aria-label="Resultados del mes"
        >
          <div className="flex items-center justify-between">
            <Link
              href={`/?mes=${mesATexto(mesAnterior(mes))}`}
              aria-label="Mes anterior"
              className="flex h-11 w-11 items-center justify-center rounded-full text-2xl text-primario active:bg-fondo"
            >
              ‹
            </Link>
            <h2 className="text-lg font-semibold">{nombreMes(mes)}</h2>
            {esMesFuturo(siguiente, hoy) ? (
              <span className="h-11 w-11" />
            ) : (
              <Link
                href={`/?mes=${mesATexto(siguiente)}`}
                aria-label="Mes siguiente"
                className="flex h-11 w-11 items-center justify-center rounded-full text-2xl text-primario active:bg-fondo"
              >
                ›
              </Link>
            )}
          </div>
          {mesVacio ? (
            <p className="py-3 text-center text-base text-tinta-3">
              Sin viajes este mes.
            </p>
          ) : (
            <dl className="mt-2 divide-y divide-slate-100 text-base">
              <Fila
                titulo="Facturado"
                valor={<Montos montos={resultados.facturado} />}
              />
              <Fila
                titulo="Cobrado"
                valor={<Montos montos={resultados.cobrado} />}
              />
              <Fila
                titulo="Recuperado"
                ayuda="Cobrado de autos que ya estaban vencidos"
                valor={<Montos montos={resultados.recuperado} />}
                destacado={tieneMonto(resultados.recuperado)}
              />
              <Fila titulo="Viajes" valor={resultados.viajes} />
            </dl>
          )}
          <Link href="/metricas" className="mt-1 flex min-h-toque items-center justify-end text-sm font-medium text-primario">
            Ver métricas →
          </Link>
        </section>
      </div>

      {/* Columna derecha (en la computadora): los viajes del día */}
      <div className="contents lg:flex lg:flex-col lg:gap-5">
        {atrasados.length > 0 && (
          <ListaViajes
            titulo="Atrasados"
            tono="alerta"
            viajes={atrasados}
            hoy={hoy}
            mes={mesTexto}
            clase="order-2 lg:order-none"
          />
        )}
        <ListaViajes
          titulo="En curso"
          vacio="Ningún viaje en la ruta."
          viajes={enCurso}
          hoy={hoy}
          mes={mesTexto}
          // Sin viajes en la ruta, el aviso "Ningún viaje" no ocupa el lugar de arriba
          clase={enCurso.length > 0 ? "order-2 lg:order-none" : "order-6 lg:order-none"}
        />
        <ListaViajes
          titulo="Próximos 7 días"
          vacio="Sin viajes programados."
          viajes={proximos}
          hoy={hoy}
          mes={mesTexto}
          clase="order-6 lg:order-none"
        />
      </div>
    </div>
  );
}

/** "Gastó de más" en 2 viajes seguidos: un toque lleva al último viaje. */
function AlertasCombustible({ alertas }: { alertas: Alerta[] }) {
  if (alertas.length === 0) return null;
  return (
    <section aria-label="Avisos de combustible" className="order-4 flex flex-col gap-2 lg:order-none">
      <TituloSeccion titulo="Combustible de más" tono="peligro" />
      <ul className="divide-y divide-slate-100 rounded-tarjeta bg-superficie shadow-tarjeta">
        {alertas.map((a) => (
          <li key={a.clave}>
            <Link href={`/viajes/${a.viajes[0].id}`} className="block p-4 active:bg-fondo">
              <p className="text-lg font-semibold break-words">{a.quien}</p>
              <p className="text-base text-tinta-2">
                Gastó más de lo esperado en {a.viajes.length} viajes seguidos:{" "}
                {a.viajes.map((v) => `#${v.numero} (${formatearDesvio(v.desvio)})`).join(", ")}
              </p>
              <p className="mt-1 text-sm font-medium text-primario">Ver el último viaje →</p>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Service, VTV, seguro… vencidos o por vencer: un toque lleva a la unidad para registrarlo. */
function AvisosMantenimiento({ avisos }: { avisos: AvisoMantenimiento[] }) {
  if (avisos.length === 0) return null;
  const vencidos = avisos.filter((a) => a.estado.estado === "vencido").length;
  return (
    <section aria-label="Avisos de mantenimiento" className="order-4 flex flex-col gap-2 lg:order-none">
      <TituloSeccion titulo="Mantenimiento" tono={vencidos > 0 ? "peligro" : "advertencia"} />
      <ul className="divide-y divide-slate-100 rounded-tarjeta bg-superficie shadow-tarjeta">
        {avisos.slice(0, 4).map((a) => (
          <li key={a.control_id}>
            <Link href={`/mantenimiento/${a.unidad_id}`} className="block p-4 active:bg-fondo">
              <p className="text-lg font-semibold break-words">
                {a.control} · {a.unidad}
              </p>
              <p className={`text-base font-medium ${a.estado.estado === "vencido" ? "text-peligro" : "text-advertencia-fuerte"}`}>{cuandoToca(a.estado)}</p>
            </Link>
          </li>
        ))}
      </ul>
      {avisos.length > 4 && (
        <Link href="/mantenimiento" className="inline-flex min-h-toque items-center self-start text-base font-medium text-primario">
          Ver los {avisos.length} avisos →
        </Link>
      )}
    </section>
  );
}

function Fila({
  titulo,
  valor,
  ayuda,
  destacado,
}: {
  titulo: string;
  valor: React.ReactNode;
  ayuda?: string;
  destacado?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-3 py-2">
      <dt>
        <span className="font-medium text-tinta-2">{titulo}</span>
        {ayuda && <span className="block text-xs text-tinta-3">{ayuda}</span>}
      </dt>
      <dd
        className={`text-right font-semibold tabular-nums ${destacado ? "text-exito" : ""}`}
      >
        {valor}
      </dd>
    </div>
  );
}

function ListaViajes({
  titulo,
  viajes,
  hoy,
  mes,
  vacio,
  tono,
  clase = "",
}: {
  titulo: string;
  viajes: ViajeHoy[];
  hoy: string;
  mes: string | null;
  vacio?: string;
  tono?: "alerta";
  clase?: string;
}) {
  return (
    <section className={`flex flex-col gap-2 ${clase}`}>
      <TituloSeccion titulo={titulo} cantidad={viajes.length} tono={tono === "alerta" ? "advertencia" : undefined} />
      {viajes.length === 0 ? (
        <p className="rounded-tarjeta bg-superficie p-4 text-base text-tinta-3 shadow-tarjeta">{vacio}</p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-tarjeta bg-superficie shadow-tarjeta">
          {viajes.map((v) => (
            <li key={v.id} className="p-4">
              <Link href={`/viajes/${v.id}`} className="block">
                <p className="text-sm text-tinta-3">
                  <span className="font-semibold text-tinta-2">#{v.numero}</span> · {v.fecha_salida === hoy ? "hoy" : formatearFecha(v.fecha_salida)}
                  {tono === "alerta" && <span className="font-medium text-advertencia-fuerte"> · debía salir y no empezó</span>}
                </p>
                <p className="mt-0.5 text-lg font-semibold break-words">
                  {v.origen} → {v.destino}
                </p>
                <p className="text-sm text-tinta-3">
                  {[
                    v.unidad,
                    v.chofer,
                    v.entregados > 0
                      ? `${v.entregados} de ${v.autos} ${v.autos === 1 ? "entregado" : "entregados"}`
                      : `${v.autos} ${v.autos === 1 ? "auto" : "autos"}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </Link>
              <div className="mt-3 empty:hidden">
                <Accion viaje={v} hoy={hoy} mes={mes} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Accion({
  viaje,
  hoy,
  mes,
}: {
  viaje: ViajeHoy;
  hoy: string;
  mes: string | null;
}) {
  const comun = {
    viajeId: viaje.id,
    numero: viaje.numero,
    desde: viaje.estado,
    mes,
  };
  // Terminar = entregar con firma: cada entrega deja su constancia (sin firma: en el viaje, "Otras opciones").
  if (viaje.estado === "en_viaje")
    return (
      <Boton href={`/viajes/${viaje.id}/entregar`} tamano="accion" ancho>
        Entregar con firma
      </Boton>
    );
  if (viaje.estado === "en_retiro")
    return (
      <BotonAccionRapida {...comun} hacia="en_viaje" texto="Empezó el viaje" />
    );
  if (puedeEmpezar(viaje, hoy))
    return (
      <BotonAccionRapida {...comun} hacia="en_viaje" texto="Empezó el viaje" />
    );
  return (
    <p className="text-sm text-tinta-3">
      Sale el {formatearFecha(viaje.fecha_salida)}
    </p>
  );
}

/** Confirmación de la última acción, con Deshacer para un toque equivocado. */
function AvisoAccion({
  sp,
  mes,
}: {
  sp: Record<string, string | string[] | undefined>;
  mes: string | null;
}) {
  const { hecho, n, desde, hacia } = sp;
  if (
    typeof hecho !== "string" ||
    typeof desde !== "string" ||
    typeof hacia !== "string" ||
    !(hacia in NOMBRE_ESTADO)
  ) {
    return null;
  }
  const numero = Number(n);
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-base text-emerald-900"
    >
      <span>
        Viaje #{numero}: {NOMBRE_ESTADO[hacia as EstadoViaje].toLowerCase()}.
      </span>
      <BotonAccionRapida
        viajeId={hecho}
        numero={numero}
        desde={hacia}
        hacia={desde}
        mes={mes}
        texto="Deshacer"
        variante="link"
      />
    </div>
  );
}
