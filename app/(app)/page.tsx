import { exigirApp } from "@/lib/guardia";
import { InicioNuevo } from "./InicioNuevo";
import { soyAdminPlataforma } from "@/lib/datos-plataforma";
import Link from "next/link";
import { AlertasCombustible, AvisoAccion, AvisosMantenimiento, ListaViajes, ResultadosMes, tieneMonto } from "./inicio-partes";
import { ListaParaLlamar, ListaParaReclamar } from "@/components/Cobranza";
import { Montos } from "@/components/Montos";
import { type Alerta, alertasRepetidas } from "@/lib/combustible";
import { obtenerItemsSaldo, obtenerSesion } from "@/lib/datos";
import { combustibleDeViajes, umbralesCombustible } from "@/lib/datos-combustible";
import { avisosDeMantenimiento } from "@/lib/datos-mantenimiento";
import type { Aviso as AvisoMantenimiento } from "@/lib/mantenimiento";
import { agruparPendientes } from "@/lib/cobranza";
import { obtenerCobranza } from "@/lib/datos-cobranza";
import { obtenerResultados, obtenerViajesHoy } from "@/lib/datos-hoy";
import { hoyEnArgentina, sumarDias } from "@/lib/formato";
import { clasificarViajesHoy, esMesFuturo, type Mes, mesATexto, mesDe, mesDesdeTexto } from "@/lib/hoy";
import { resumenCobros } from "@/lib/tablero";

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

  // Inicio nuevo a prueba: por ahora solo soporte (se pasa a todos cuando Gabi lo apruebe).
  if (soporte)
    return (
      <InicioNuevo
        nombre={perfil?.nombre ?? ""}
        hoy={hoy}
        mes={mes}
        mesTexto={mesTexto}
        sp={sp}
        resultados={resultados}
        porCobrar={porCobrar}
        vencido={vencido}
        atrasados={atrasados}
        enCurso={enCurso}
        proximos={proximos}
        recordar={recordar}
        llamar={llamar}
        alertasCombustible={alertasCombustible}
        avisosMant={avisosMant}
      />
    );

  return (
    <div className="flex flex-col gap-5 lg:grid lg:grid-cols-2 lg:items-start lg:gap-8">
      <div className="empty:hidden lg:col-span-2">
        <AvisoAccion sp={sp} mes={mesTexto} />
      </div>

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

        <ResultadosMes mes={mes} hoy={hoy} resultados={resultados} clase="order-5 lg:order-none" />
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
