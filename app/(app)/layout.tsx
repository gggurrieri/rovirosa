import { BarraInferior } from "@/components/BarraInferior";
import { Bloqueo } from "@/components/Bloqueo";
import { OfertaLlave } from "@/components/OfertaLlave";
import { OfertaNotificaciones } from "@/components/OfertaNotificaciones";
import { MenuLateral } from "@/components/MenuLateral";
import { ProveedorTour } from "@/components/tour/Tour";
import { scriptBloqueo } from "@/lib/bloqueo";
import { scriptDesafio } from "@/lib/desafio-llave";
import { configSupabase } from "@/lib/supabase/config";
import { obtenerSesion, puedeVerOperacion } from "@/lib/datos";
import { exigirApp } from "@/lib/guardia";
import { SesionViva } from "@/components/sesion/SesionViva";
import { SinAcceso } from "./SinAcceso";
import { AsistenteFlotante } from "@/components/asistente/AsistenteFlotante";
import { AvisoVersionNueva } from "@/components/AvisoVersionNueva";
import { AvisosSoporte } from "@/components/AvisosSoporte";
import { misAvisos } from "@/lib/datos-avisos";
import { misFunciones } from "@/lib/datos-funciones";
import { misNovedades } from "@/lib/datos-novedades";
import { ProveedorNovedades } from "@/components/Novedades";
import { modoAsistente } from "@/lib/datos-plataforma";

/**
 * Dos puestos, una sola web: en el celular, encabezado arriba y barra abajo;
 * desde 1024 px, menú lateral y contenido ancho.
 */
export default async function LayoutAutenticado({
  children,
}: LayoutProps<"/">) {
  await exigirApp(); // también en cada page.tsx: al cambiar de pantalla Next.js no vuelve a armar el layout
  // En paralelo: qué asistente se muestra (prototipo para soporte, beta para el dueño si su empresa la tiene).
  const [{ userId, email, perfil, acceso, autenticadoHace, autenticadoEn }, modo, activas, avisos, novedades] = await Promise.all([
    obtenerSesion(),
    modoAsistente(),
    misFunciones(),
    misAvisos(),
    misNovedades(),
  ]);
  const funciones = perfil ? [...activas] : [];
  const empresa = perfil?.empresa || "TrakRoad";
  const asistente = puedeVerOperacion(perfil) ? modo : null;
  const conAsistente = asistente !== null;

  return (
    <>
      {perfil && (
        // Antes que el contenido: si toca bloquear, lo oculta antes de mostrarlo.
        <script
          dangerouslySetInnerHTML={{
            __html: scriptBloqueo(userId, perfil.bloqueo_minutos),
          }}
        />
      )}
      {perfil && (
        // Si quedó bloqueada, pide ya el desafío de la llave (Face ID sale antes).
        <script dangerouslySetInnerHTML={{ __html: scriptDesafio(configSupabase().url, configSupabase().anonKey, true) }} />
      )}
      <ProveedorNovedades inicial={perfil ? novedades : []}>
      <div
        data-contenido-app
        className="min-h-dvh pb-[calc(4rem+env(safe-area-inset-bottom))] transition-[padding] duration-150 motion-reduce:transition-none lg:pb-0 lg:pl-60 lg:menu-cerrado:pl-16"
      >
        <header className="sticky top-0 z-10 bg-sky-700 px-4 pt-[env(safe-area-inset-top)] text-white shadow lg:hidden">
          <p className="mx-auto flex h-14 max-w-md items-center gap-1.5 truncate text-lg font-semibold">
            {perfil && <span className="font-normal text-sky-100">Empresa:</span>}
            <span className="truncate">{empresa}</span>
          </p>
        </header>
        <MenuLateral empresa={empresa} conEtiqueta={Boolean(perfil)} esDueno={perfil?.rol === "dueno"} funciones={funciones} />
        <main className={`mx-auto w-full max-w-md px-4 py-5 lg:max-w-6xl lg:px-8 lg:py-8 ${conAsistente ? "pb-20 lg:pb-24" : ""}`}>
          {puedeVerOperacion(perfil) ? (
            <>
              {/* Solo justo después de entrar con la contraseña (15 min): agregar una llave más tarde pide la contraseña de nuevo */}
              {autenticadoHace !== null && autenticadoHace <= 900 && <OfertaLlave userId={userId} autenticadoEn={autenticadoEn} />}
              {activas.has("notificaciones") && (
                <OfertaNotificaciones userId={userId} conOfertaLlave={autenticadoHace !== null && autenticadoHace <= 900} esDueno={perfil?.rol === "dueno"} />
              )}
              <AvisosSoporte avisos={avisos} />
              <ProveedorTour activo={activas.has("tour")} usuario={userId}>{children}</ProveedorTour>
            </>
          ) : (
            <SinAcceso
              email={email}
              conPerfil={perfil !== null}
              acceso={acceso}
            />
          )}
        </main>
        <BarraInferior />
      </div>
      </ProveedorNovedades>
      {asistente && <AsistenteFlotante modo={asistente} />}
      <SesionViva />
      <AvisoVersionNueva />
      {perfil && <Bloqueo userId={userId} minutos={perfil.bloqueo_minutos} />}
    </>
  );
}
