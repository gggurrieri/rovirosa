import type { Metadata } from "next";
import Link from "next/link";
import { cerrarSesion } from "@/app/login/actions";
import { EnlaceInstalar } from "@/components/EnlaceInstalar";
import { GrupoMenu, ItemMenu } from "@/components/ui";
import { obtenerSesion } from "@/lib/datos";
import { NOMBRE_ROL } from "@/lib/usuarios";

export const metadata: Metadata = { title: "Más · TrakRoad" };

/**
 * Más: opciones agrupadas (como la Configuración del celular), lo más usado primero.
 * Clientes y Configuración ya están en el menú lateral de la computadora: acá solo en el celular.
 */
export default async function Mas() {
  const { email, perfil } = await obtenerSesion();
  const dueno = perfil?.rol === "dueno";
  const gestiona = perfil?.rol === "dueno" || perfil?.rol === "administrativo";
  const inicial = (perfil?.nombre ?? email).trim().charAt(0).toUpperCase();

  return (
    <div className="flex flex-col gap-6 lg:max-w-xl">
      <h1 className="text-2xl font-bold">Más</h1>

      <section aria-label="Tu cuenta" className="flex items-center gap-4 rounded-tarjeta bg-superficie p-4 shadow-tarjeta">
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

      {gestiona && (
        <GrupoMenu titulo="Cobros y clientes">
          <ItemMenu href="/clientes" icono="🧑‍💼" titulo="Clientes" detalle="Fichas, saldos y recordatorios" className="lg:hidden" />
          {dueno && <ItemMenu href="/mas/datos-cobro" icono="💳" titulo="Datos para cobrar" detalle="Alias, CBU, mensajes y plazos" />}
        </GrupoMenu>
      )}

      {perfil && (
        <GrupoMenu titulo="Empresa">
          <ItemMenu href="/configuracion" icono="⚙️" titulo="Configuración" detalle="Tarifas, unidades y choferes" className="lg:hidden" />
          {dueno && <ItemMenu href="/mas/usuarios" icono="👥" titulo="Usuarios" detalle="Invitar y desactivar" />}
          {dueno && <ItemMenu href="/mas/exportar" icono="⬇️" titulo="Exportar todos los datos" detalle="Un .zip con planillas de Excel" />}
        </GrupoMenu>
      )}

      <GrupoMenu titulo="Tu celular">
        {perfil && <ItemMenu href="/mas/seguridad" icono="🔐" titulo="Face ID y bloqueo" detalle="Entrar sin contraseña" />}
        {gestiona && <ItemMenu href="/mas/calendario-google" icono="📅" titulo="Calendario en Google" detalle="Los viajes en tu calendario" />}
        <EnlaceInstalar />
        {perfil && <ItemMenu href="/mas/diagnostico" icono="⏱️" titulo="Velocidad" detalle="Si la app anda lenta, medila" />}
      </GrupoMenu>

      <form action={cerrarSesion} className="overflow-hidden rounded-tarjeta bg-superficie shadow-tarjeta">
        <button type="submit" className="flex min-h-14 w-full items-center justify-center text-base font-semibold text-peligro active:bg-peligro-suave">
          Cerrar sesión
        </button>
      </form>

      <Link href="/diseno" className="inline-flex min-h-toque items-center self-center text-sm text-tinta-3 underline">
        Sistema de diseño (para el equipo)
      </Link>
    </div>
  );
}
