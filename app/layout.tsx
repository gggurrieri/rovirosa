import type { Metadata, Viewport } from "next";
import { scriptMenu } from "@/lib/menu";
import { RegistrarApp } from "@/components/RegistrarApp";
import "./globals.css";

export const metadata: Metadata = {
  title: "TrakRoad",
  description: "Viajes y cobros de transporte de autos",
  applicationName: "TrakRoad",
  // Archivo fijo en public/: lo entrega la red de Netlify al instante, sin despertar el servidor.
  manifest: "/manifest.webmanifest",
  // En el iPhone, "Agregar a inicio" la abre a pantalla completa con este nombre.
  appleWebApp: { capable: true, title: "TrakRoad", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0369a1",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: los scripts de arriba marcan <html> (cargada, bloqueado) antes de que React lo tome.
    <html lang="es-AR" className="h-full antialiased" suppressHydrationWarning>
      <body className="min-h-full bg-slate-100 text-slate-900">
        {/* Pantalla de inicio: el logo mientras carga la app instalada (solo a pantalla completa). Se va
            sola cuando termina de cargar; si algo falla, el CSS la esconde igual a los 4 segundos. */}
        <div id="pantalla-inicio" aria-hidden="true">
          <div className="flex h-24 w-24 items-center justify-center rounded-[1.75rem] bg-white text-5xl font-bold text-sky-700 shadow-lg">T</div>
          <p className="text-2xl font-bold text-white">TrakRoad</p>
        </div>
        <script
          dangerouslySetInnerHTML={{
            // El toque se ve al instante: Safari del iPhone no pinta el estado "presionado" (:active) de
            // botones y links si la página no escucha toques.
            __html: `addEventListener("DOMContentLoaded",function(){document.documentElement.dataset.cargada="1"});addEventListener("touchstart",function(){},{passive:true})`,
          }}
        />
        {/* Menú lateral abierto o achicado, antes de pintar (sin parpadeo). Va acá y no en el layout de la app:
            al entrar desde /login la navegación es interna y un script agregado por React no se ejecuta. */}
        <script dangerouslySetInnerHTML={{ __html: scriptMenu() }} />
        {children}
        <RegistrarApp />
      </body>
    </html>
  );
}
