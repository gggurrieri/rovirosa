import { exigirApp } from "@/lib/guardia";
import { InicioNuevo } from "./InicioNuevo";
import { type Alerta, alertasRepetidas } from "@/lib/combustible";
import { obtenerItemsSaldo, obtenerSesion, puedeVerOperacion } from "@/lib/datos";
import { misFunciones } from "@/lib/datos-funciones";
import { misPrimerosPasos } from "@/lib/datos-primeros-pasos";
import { modoAsistente } from "@/lib/datos-plataforma";
import { combustibleDeViajes, umbralesCombustible } from "@/lib/datos-combustible";
import { autosSinIdentificar } from "@/lib/datos-identificacion";
import { constanciasSinMandar } from "@/lib/datos-constancias";
import type { SinMandar } from "@/lib/envio-constancia";
import { avisosDeMantenimiento } from "@/lib/datos-mantenimiento";
import { pedidosDeLugar } from "@/lib/datos-pedidos";
import type { PedidoOficina } from "@/lib/salidas";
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

  const [{ perfil }, modo, funciones] = await Promise.all([obtenerSesion(), modoAsistente(), misFunciones()]);
  const esDueno = perfil?.rol === "dueno";
  const ningunaSinMandar: SinMandar = { total: 0, viajes: [] };
  const conSalidas = puedeVerOperacion(perfil) && funciones.has("proximas_salidas");
  const ninguno: PedidoOficina[] = [];
  const [resultados, items, viajes, cobranza, alertasCombustible, avisosMant, primerosPasos, sinIdentificar, sinMandar, pedidosLugar, reservasCargar] = await Promise.all([
    obtenerResultados(mes),
    obtenerItemsSaldo(),
    obtenerViajesHoy(hoy),
    obtenerCobranza(),
    // Combustible de más en 2 viajes seguidos (últimos 90 días): solo para el dueño
    esDueno && funciones.has("combustible")
      ? Promise.all([combustibleDeViajes({ desde: sumarDias(hoy, -90), hasta: hoy }), umbralesCombustible()]).then(([v, u]) => alertasRepetidas(v, u))
      : Promise.resolve([] as Alerta[]),
    // Mantenimiento vencido o por vencer: solo para el dueño
    esDueno && funciones.has("mantenimiento") ? avisosDeMantenimiento(hoy) : Promise.resolve([] as AvisoMantenimiento[]),
    // «Empezá a usar TrakRoad»: la base decide si hay tarjeta (rol, funcionalidad, oculta)
    funciones.has("primeros_pasos") ? misPrimerosPasos() : Promise.resolve(null),
    // Autos sin patente ni chasis por entregar: dueño y administración (solo hace falta el total)
    puedeVerOperacion(perfil) ? autosSinIdentificar(1).then((r) => r.total) : Promise.resolve(0),
    // Constancias firmadas sin mandarle al cliente: dueño y administración, con la entrega con firma
    // prendida. Es un aviso: si falla, Inicio sale igual sin él.
    puedeVerOperacion(perfil) && funciones.has("constancia") ? constanciasSinMandar().catch(() => ningunaSinMandar) : Promise.resolve(ningunaSinMandar),
    // Pedidos de lugar de los clientes (próximas salidas): dueño y administración. Es un aviso: si
    // falla, Inicio sale igual sin él.
    conSalidas ? pedidosDeLugar("pendientes").then((r) => r ?? ninguno) : Promise.resolve(ninguno),
    // Reservas aprobadas con autos por cargar: las carga la administración desde la compu
    conSalidas && perfil?.rol === "administrativo" ? pedidosDeLugar("cargar").then((r) => r ?? ninguno) : Promise.resolve(ninguno),
  ]);
  // Cobranza escalonada: los recordatorios que tocan hoy (los 3 más atrasados) y las llamadas del dueño.
  // Con los recordatorios apagados para la empresa, Inicio no los pide.
  const { recordar, llamar } = funciones.has("recordatorios") ? agruparPendientes(cobranza) : { recordar: [], llamar: [] };
  const { porCobrar, vencido } = resumenCobros(items);
  const { atrasados, enCurso, proximos } = clasificarViajesHoy(viajes, hoy);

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
      sinIdentificar={sinIdentificar}
      sinMandar={sinMandar}
      pedidosLugar={pedidosLugar}
      reservasCargar={reservasCargar}
      // Igual que el ícono flotante del layout: prototipo (soporte) o beta (dueño con la beta prendida).
      asistente={puedeVerOperacion(perfil) ? modo : null}
      rol={perfil?.rol}
      conFirma={funciones.has("constancia")}
      primerosPasos={primerosPasos}
    />
  );
}
