import { exigirApp } from "@/lib/guardia";
import { InicioNuevo } from "./InicioNuevo";
import { type Alerta, alertasRepetidas } from "@/lib/combustible";
import { obtenerItemsSaldo, obtenerSesion, puedeVerOperacion } from "@/lib/datos";
import { soyAdminPlataforma } from "@/lib/datos-plataforma";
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
      // El asistente es un prototipo: solo soporte (igual que el ícono flotante del layout).
      conAsistente={puedeVerOperacion(perfil) && soporte}
      rol={perfil?.rol}
    />
  );
}
