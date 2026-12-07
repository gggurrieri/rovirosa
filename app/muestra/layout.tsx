import { exigirApp } from "@/lib/guardia";
import type { Metadata } from "next";
import { Archivo } from "next/font/google";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Bloqueo } from "@/components/Bloqueo";
import { SesionViva } from "@/components/sesion/SesionViva";
import { scriptBloqueo } from "@/lib/bloqueo";
import { scriptDesafio } from "@/lib/desafio-llave";
import { configSupabase } from "@/lib/supabase/config";
import { obtenerSesion, puedeVerOperacion } from "@/lib/datos";
import { IconoCamion, IconoCobros, IconoInicio, IconoMas, IconoMetricas } from "./Iconos";
import "./billete.css";

// Muestra de diseño "Billete": una pantalla para decidir antes de aplicar el diseño a toda la app.
// Mismos permisos y mismo bloqueo por inactividad que la app; los enlaces llevan a las pantallas reales.

const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-billete", display: "swap" });

export const metadata: Metadata = { title: "Muestra de diseño · TrakRoad", robots: { index: false } };

const SECCIONES = [
  { href: "/muestra/inicio", texto: "Inicio", Icono: IconoInicio, activa: true },
  { href: "/viajes", texto: "Viajes", Icono: IconoCamion, activa: false },
  { href: "/cobros", texto: "Cobros", Icono: IconoCobros, activa: false },
  { href: "/metricas", texto: "Métricas", Icono: IconoMetricas, activa: false },
  { href: "/mas", texto: "Más", Icono: IconoMas, activa: false },
];

export default async function LayoutMuestra({ children }: { children: React.ReactNode }) {
  await exigirApp();
  const { userId, perfil } = await obtenerSesion();
  if (!userId) redirect("/login");
  if (!puedeVerOperacion(perfil)) redirect("/");

  return (
    <div className={`billete ${archivo.variable}`}>
      <script dangerouslySetInnerHTML={{ __html: scriptBloqueo(userId, perfil.bloqueo_minutos) }} />
      <script dangerouslySetInnerHTML={{ __html: scriptDesafio(configSupabase().url, configSupabase().anonKey, true) }} />
      <div data-contenido-app className="min-h-dvh pb-[calc(4.5rem+env(safe-area-inset-bottom))] lg:pb-0 lg:pl-64">
        {/* Celular: barra de tinta arriba */}
        <header className="sticky top-0 z-10 bg-[var(--b-tinta)] px-4 pt-[env(safe-area-inset-top)] text-white lg:hidden">
          <div className="mx-auto flex h-14 max-w-md items-center justify-between gap-3">
            <p className="ancho truncate text-lg font-semibold">{perfil.empresa}</p>
            <p className="shrink-0 text-xs text-[var(--b-tinta-suave)]">Muestra de diseño</p>
          </div>
        </header>

        {/* Computadora: barra lateral de tinta */}
        <nav aria-label="Secciones (muestra)" className="fixed inset-y-0 left-0 hidden w-64 flex-col gap-1 bg-[var(--b-tinta)] px-4 py-6 text-white lg:flex">
          <p className="ancho px-3 text-xl font-semibold">{perfil.empresa}</p>
          <p className="mb-6 px-3 text-sm text-[var(--b-tinta-suave)]">Muestra de diseño</p>
          {SECCIONES.map(({ href, texto, Icono, activa }) => (
            <Link
              key={href}
              href={href}
              aria-current={activa ? "page" : undefined}
              className={`flex min-h-11 items-center gap-3 rounded-lg px-3 text-base ${activa ? "bg-white/12 font-semibold" : "text-[var(--b-tinta-suave)] hover:bg-white/8 hover:text-white"}`}
            >
              <Icono className="h-5 w-5" />
              {texto}
            </Link>
          ))}
        </nav>

        <main className="mx-auto w-full max-w-md px-4 py-5 lg:max-w-6xl lg:px-10 lg:py-10">{children}</main>

        {/* Celular: barra de abajo */}
        <nav
          aria-label="Secciones (muestra, celular)"
          className="fixed inset-x-0 bottom-0 z-10 border-t border-[var(--b-linea)] bg-[var(--b-superficie)] pb-[env(safe-area-inset-bottom)] lg:hidden"
        >
          <ul className="mx-auto grid h-16 max-w-md grid-cols-5">
            {SECCIONES.map(({ href, texto, Icono, activa }) => (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={activa ? "page" : undefined}
                  className={`flex h-full flex-col items-center justify-center gap-0.5 text-xs ${activa ? "font-semibold text-[var(--b-accion)]" : "text-[var(--b-texto-2)]"}`}
                >
                  <Icono className="h-6 w-6" />
                  {texto}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <Bloqueo userId={userId} minutos={perfil.bloqueo_minutos} />
      <SesionViva />
    </div>
  );
}
