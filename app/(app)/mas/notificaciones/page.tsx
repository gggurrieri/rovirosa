import { exigirApp } from "@/lib/guardia";
import type { Metadata } from "next";
import { LinkVolver, Tarjeta } from "@/components/ui";
import { obtenerSesion } from "@/lib/datos";
import { misFunciones } from "@/lib/datos-funciones";
import { PREFERENCIAS_POR_DEFECTO, type PreferenciasNotificacion } from "@/lib/notificaciones";
import { crearClienteServidor } from "@/lib/supabase/server";
import { PanelNotificaciones } from "./PanelNotificaciones";

export const metadata: Metadata = { title: "Notificaciones · TrakRoad" };

/** Más → Notificaciones: activar en este dispositivo, qué avisar (cobros, pagos, entregas, viajes, mantenimiento y pedidos de lugar), cómo se ven y horario de silencio. */
export default async function Notificaciones() {
  await exigirApp();
  const [{ perfil }, funciones] = await Promise.all([obtenerSesion(), misFunciones()]);
  const gestiona = perfil?.rol === "dueno" || perfil?.rol === "administrativo";

  if (!gestiona || !funciones.has("notificaciones")) {
    return (
      <div className="flex flex-col gap-5 lg:max-w-2xl">
        <LinkVolver href="/mas">Más</LinkVolver>
        <h1 className="text-2xl font-bold">Notificaciones</h1>
        <Tarjeta>
          <p className="text-base text-tinta-2">Las notificaciones no están disponibles para tu usuario.</p>
        </Tarjeta>
      </div>
    );
  }

  const supabase = await crearClienteServidor();
  const [{ data: prefs }, { data: subs }] = await Promise.all([
    supabase.rpc("mis_preferencias_notificacion"),
    // RLS: cada usuario ve solo sus dispositivos.
    supabase.from("suscripciones_push").select("endpoint").is("baja_en", null),
  ]);
  const p = (prefs ?? {}) as Partial<PreferenciasNotificacion & { hora_resumen: number; hora_proximo_viaje: number }>;
  const inicial: PreferenciasNotificacion = {
    resumen_cobros: p.resumen_cobros ?? perfil?.rol === "dueno",
    proximo_viaje: p.proximo_viaje ?? PREFERENCIAS_POR_DEFECTO.proximo_viaje,
    ocultar_montos: p.ocultar_montos ?? perfil?.rol === "dueno", // el dueño arranca sin ver la plata
    pagos: p.pagos ?? perfil?.rol === "dueno", // el administrativo los registra: no se los avisamos
    entregas: p.entregas ?? PREFERENCIAS_POR_DEFECTO.entregas,
    mantenimiento: p.mantenimiento ?? PREFERENCIAS_POR_DEFECTO.mantenimiento,
    pedidos: p.pedidos ?? perfil?.rol === "dueno", // el dueño aprueba los pedidos de lugar
    silencio_desde: p.silencio_desde ?? PREFERENCIAS_POR_DEFECTO.silencio_desde,
    silencio_hasta: p.silencio_hasta ?? PREFERENCIAS_POR_DEFECTO.silencio_hasta,
  };

  return (
    <div className="flex flex-col gap-5 lg:max-w-2xl min-[1400px]:max-w-none xl:menu-cerrado:max-w-none">
      <LinkVolver href="/mas">Más</LinkVolver>
      <h1 className="text-2xl font-bold">Notificaciones</h1>
      <PanelNotificaciones
        inicial={inicial}
        activos={(subs ?? []).map((s) => s.endpoint as string)}
        horaResumen={p.hora_resumen ?? 9}
        horaViaje={p.hora_proximo_viaje ?? 19}
        conPedidos={funciones.has("proximas_salidas")}
      />
    </div>
  );
}
