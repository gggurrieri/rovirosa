import { exigirApp } from "@/lib/guardia";
import type { Metadata } from "next";
import { FormCerrarSesion } from "@/components/FormCerrarSesion";
import { GrupoMenu, ItemMenu } from "@/components/ui";
import { obtenerSesion } from "@/lib/datos";
import { misFunciones } from "@/lib/datos-funciones";
import { soyAdminPlataforma } from "@/lib/datos-plataforma";
import { NOMBRE_ROL } from "@/lib/usuarios";
import { Tour } from "@/components/tour/Tour";

export const metadata: Metadata = { title: "Más · TrakRoad" };

/**
 * Más: opciones agrupadas (como la Configuración del celular), lo más usado primero.
 * Clientes y Configuración ya están en el menú lateral de la computadora: acá solo en el celular.
 * Instalar la app (/mas/instalar), Velocidad (/mas/diagnostico) y el sistema de diseño (/diseno)
 * no están en el menú: son herramientas de soporte y del equipo, se llega con el link.
 */
export default async function Mas() {
  await exigirApp();
  const [{ email, perfil }, admin, funciones] = await Promise.all([obtenerSesion(), soyAdminPlataforma(), misFunciones()]);
  const dueno = perfil?.rol === "dueno";
  const gestiona = perfil?.rol === "dueno" || perfil?.rol === "administrativo";
  const inicial = (perfil?.nombre ?? email).trim().charAt(0).toUpperCase();

  return (
    <div className="flex flex-col gap-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-8">
      <div className="flex items-center justify-between gap-3 lg:col-span-2">
        <h1 className="text-2xl font-bold">Más</h1>
        <Tour id="mas" />
      </div>

      <section aria-label="Tu cuenta" className="flex items-center gap-4 rounded-tarjeta bg-superficie p-4 shadow-tarjeta lg:col-span-2">
        <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primario text-xl font-bold text-white">
          {inicial}
        </span>
        <div className="min-w-0">
          <p className="text-lg font-semibold break-words">{perfil?.nombre}</p>
          <p className="text-sm break-all text-tinta-3">
            {email}
            {perfil && ` · ${NOMBRE_ROL[perfil.rol]}`}
          </p>
        </div>
      </section>

      {/* En la computadora, dos columnas que crecen cada una por su lado (sin huecos por alinear filas).
          En el celular los contenedores no existen (contents) y el orden lo da order-*. */}
      <div className="contents lg:flex lg:flex-col lg:gap-6">
        {gestiona && (
          // Sin «Datos para cobrar» (solo el dueño), todo el grupo ya está en el menú lateral: en la computadora no se muestra vacío.
          <GrupoMenu titulo="Cobros, clientes y gastos" className={`order-1 ${dueno ? "" : "lg:hidden"}`}>
            <ItemMenu href="/clientes" icono="🧑‍💼" titulo="Clientes" detalle="Fichas, saldos y recordatorios" className="lg:hidden" />
            {funciones.has("gastos") && <ItemMenu href="/gastos" icono="🧾" titulo="Gastos" detalle="Combustible, peajes y viáticos de los viajes" className="lg:hidden" />}
            {funciones.has("mantenimiento") && <ItemMenu href="/mantenimiento" icono="🔧" titulo="Mantenimiento" detalle="Service, vencimientos y reparaciones" className="lg:hidden" />}
            {dueno && <ItemMenu href="/mas/datos-cobro" icono="💳" titulo="Datos para cobrar" detalle="Alias, CBU, mensajes y plazos" />}
          </GrupoMenu>
        )}

        <GrupoMenu titulo="Avisos y acceso" className="order-4">
          {gestiona && funciones.has("notificaciones") && <ItemMenu href="/mas/notificaciones" icono="🔔" titulo="Notificaciones" detalle="Avisos de cobros y viajes" />}
          {perfil && <ItemMenu href="/mas/seguridad" icono="🔐" titulo="Face ID y bloqueo" detalle="Entrar sin contraseña" />}
          {gestiona && funciones.has("calendario_google") && <ItemMenu href="/mas/calendario-google" icono="📅" titulo="Calendario en Google" detalle="Los viajes en tu calendario" />}
        </GrupoMenu>

        <FormCerrarSesion className="order-5 overflow-hidden rounded-tarjeta bg-superficie shadow-tarjeta">
          <button type="submit" className="flex min-h-14 w-full items-center justify-center text-base font-semibold text-peligro active:bg-peligro-suave">
            Cerrar sesión
          </button>
        </FormCerrarSesion>
      </div>

      <div className="contents lg:flex lg:flex-col lg:gap-6">
        {dueno && (
          <GrupoMenu titulo="Empresa" className="order-2">
            <ItemMenu href="/configuracion" icono="⚙️" titulo="Configuración" detalle="Tarifas, unidades y choferes" className="lg:hidden" />
            <ItemMenu href="/mas/usuarios" icono="👥" titulo="Usuarios" detalle="Invitar y desactivar" />
            <ItemMenu href="/mas/exportar" icono="⬇️" titulo="Exportar todos los datos" detalle="Un .zip con planillas de Excel" />
          </GrupoMenu>
        )}

        {admin && (
          <GrupoMenu titulo="TrakRoad" className="order-3">
            <ItemMenu href="/plataforma" icono="📊" titulo="Backoffice" detalle="Adopción, funcionalidades, salud y asistente (solo soporte)" />
            <ItemMenu href="/diseno/asistente" icono="💬" titulo="Prototipo del asistente" detalle="Para mostrarle al dueño, con datos de ejemplo" />
          </GrupoMenu>
        )}
      </div>
    </div>
  );
}
