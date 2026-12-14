// Service worker de TrakRoad. Hace dos cosas:
// 1. Si no hay señal, mostrar la página "Sin conexión" en vez del error del navegador. No guarda
//    viajes, cobros ni nada con datos: con plata de por medio, mostrar números viejos es peor.
// 2. Mostrar las notificaciones (Web Push) y, al tocarlas, abrir la pantalla que corresponde.
const CACHE = "tracker-v1";
const PAGINA = "/sin-conexion";
const ARCHIVOS = [PAGINA, "/iconos/icono-192.png"];

self.addEventListener("install", (evento) => {
  evento.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      for (const url of ARCHIVOS) {
        const r = await fetch(url, { cache: "reload", credentials: "omit" });
        // Nunca guardar una redirección (podría ser una pantalla con datos).
        if (r.ok && !r.redirected) await cache.put(url, r);
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (evento) => {
  evento.waitUntil(
    (async () => {
      for (const nombre of await caches.keys()) if (nombre !== CACHE) await caches.delete(nombre);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (evento) => {
  if (evento.request.mode !== "navigate") return; // todo lo demás va directo a la red
  evento.respondWith(
    fetch(evento.request).catch(async () => (await caches.match(PAGINA)) ?? Response.error()),
  );
});

// Notificaciones: el servidor manda {titulo, cuerpo, url, tag} (lib/notificaciones.ts).
// La url es siempre una ruta de TrakRoad («/cobros»): nunca se abre otro sitio.
const rutaSegura = (url) => (typeof url === "string" && /^\/[a-z]/.test(url) ? url : "/");

self.addEventListener("push", (evento) => {
  let datos = {};
  try {
    datos = evento.data ? evento.data.json() : {};
  } catch {
    datos = {};
  }
  const titulo = typeof datos.titulo === "string" ? datos.titulo : "TrakRoad";
  const tag = typeof datos.tag === "string" ? datos.tag : undefined;
  evento.waitUntil(
    self.registration.showNotification(titulo, {
      body: typeof datos.cuerpo === "string" ? datos.cuerpo : "",
      tag,
      // Si reemplaza a una anterior con la misma etiqueta (el resumen de ayer que nadie borró),
      // igual suena y aparece arriba. Sin etiqueta no se puede usar: el navegador da error.
      renotify: tag !== undefined,
      icon: "/iconos/icono-192.png",
      badge: "/iconos/icono-192.png",
      lang: "es-AR",
      data: { url: rutaSegura(datos.url) },
    }),
  );
});

self.addEventListener("notificationclick", (evento) => {
  evento.notification.close();
  const destino = new URL(rutaSegura(evento.notification.data && evento.notification.data.url), self.location.origin).href;
  evento.waitUntil(
    (async () => {
      const ventanas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      // Si TrakRoad ya está abierta, la usa (y la lleva a la pantalla); si no, la abre.
      const abierta = ventanas.find((v) => new URL(v.url).origin === self.location.origin);
      if (abierta) {
        await abierta.focus();
        if ("navigate" in abierta) await abierta.navigate(destino).catch(() => {});
        return;
      }
      await self.clients.openWindow(destino);
    })(),
  );
});
