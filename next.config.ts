import type { NextConfig } from "next";

// Sin cacheComponents: los datos de plata se leen frescos en cada pedido,
// y cada página depende de la sesión del usuario.
// Encabezados de seguridad para todas las respuestas:
// - nadie puede mostrar la app dentro de un marco de otro sitio (evita engaños de clics),
// - el navegador no "adivina" tipos de archivo, no manda la dirección completa a otros sitios,
// - y la app no pide cámara, micrófono ni ubicación, salvo el link del chofer (ver abajo).
const SEGURIDAD = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

// Versión de esta publicación: el commit en Netlify (COMMIT_REF) o la hora de la compilación en
// local. Queda escrita en el JS del navegador y en el servidor: si el celular quedó con la app
// abierta de antes, /api/version responde otra y se ofrece actualizar (AvisoVersionNueva).
const VERSION = process.env.COMMIT_REF ?? `local-${Date.now()}`;

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_VERSION: VERSION },
  async headers() {
    // Links con token secreto (chofer, constancia, recibo y seguimiento): el token no viaja a ningún otro sitio.
    const sinReferer = [{ key: "Referrer-Policy", value: "no-referrer" }];
    return [
      { source: "/:path*", headers: SEGURIDAD },
      // El link del chofer pide la ubicación al confirmar un retiro o una entrega (y la cámara
      // se abre con el selector de fotos). Va después: pisa el Permissions-Policy general.
      {
        source: "/entrega/:path*",
        headers: [...sinReferer, { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(self), payment=()" }],
      },
      { source: "/constancia/:path*", headers: sinReferer },
      { source: "/recibo/:path*", headers: sinReferer },
      // Seguimiento del cliente: tampoco se guarda en ningún caché (muestra el estado de ahora).
      {
        source: "/seguimiento/:path*",
        headers: [
          ...sinReferer,
          { key: "Cache-Control", value: "private, no-cache, no-store, max-age=0, must-revalidate" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
    ];
  },
  // Comprobantes de hasta 5 MB (más el margen del formulario). Netlify acepta hasta 6 MB.
  experimental: {
    serverActions: { bodySizeLimit: "6mb" },
    // unauthorized() y forbidden(): la guardia (lib/guardia.ts) muestra "Renovando…" o manda a
    // desbloquear sin cambiar la dirección de la pantalla pedida.
    authInterrupts: true,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
