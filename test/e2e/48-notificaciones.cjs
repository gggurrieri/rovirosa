// Notificaciones en el celular: invitación en Inicio, Más → Notificaciones (activar, qué avisar
// —cobros, pagos, entregas, viajes y mantenimiento—, cómo se ven, silencio, probar, desactivar), baja al cerrar sesión, permisos bloqueados, iPhone
// sin instalar, administrativo y empresa con la funcionalidad apagada.
// El navegador de pruebas no tiene un servicio de push real: se simula PushManager y el permiso.
const c = require("./comun.cjs");
const DUENO = "aaaaaaaa-0000-4000-8000-000000000001";
const ADMIN = "aaaaaaaa-0000-4000-8000-0000000000a5";
const OTRA = "00000000-0000-4000-8000-000000000002";
const ENDPOINT = "https://fcm.googleapis.com/fcm/send/prueba-e2e-1";

c.sql(`insert into auth.users (id, email) values ('${ADMIN}', 'administra@demo.com') on conflict do nothing`);
c.sql(`insert into public.perfiles (user_id, empresa_id, nombre, rol) values
  ('${ADMIN}', '00000000-0000-4000-8000-000000000001', 'Administrativo demo', 'administrativo') on conflict do nothing`);

/** Push simulado. La suscripción vive en localStorage para sobrevivir a los cambios de pantalla. */
function simularPush(opciones) {
  {
    const { respuesta, iphone, endpoint } = opciones;
    if (iphone) Object.defineProperty(navigator, "userAgent", { get: () => "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15" });
    const leer = () => localStorage.getItem("__sub");
    const sub = (ep) => ({
      endpoint: ep,
      toJSON: () => ({ endpoint: ep, keys: { p256dh: "B".repeat(87), auth: "A".repeat(22) } }),
      unsubscribe: async () => (localStorage.removeItem("__sub"), true),
    });
    const pushManager = {
      getSubscription: async () => (leer() ? sub(leer()) : null),
      subscribe: async () => (localStorage.setItem("__sub", endpoint), sub(endpoint)),
    };
    const reg = { pushManager };
    window.PushManager = function PushManager() {};
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: { getRegistration: async () => reg, register: async () => reg, ready: Promise.resolve(reg), addEventListener() {}, controller: null },
    });
    window.Notification = {
      get permission() {
        return localStorage.getItem("__permiso") ?? "default";
      },
      requestPermission: async () => (localStorage.setItem("__permiso", respuesta), respuesta),
    };
  }
}
async function paginaConPush(navegador, { ancho = 375, respuesta = "granted", iphone = false } = {}) {
  const page = await c.nuevaPagina(navegador, { ancho });
  await page.addInitScript(simularPush, { respuesta, iphone, endpoint: ENDPOINT });
  return page;
}
const activa = (page, nombre) => page.getByRole("switch", { name: new RegExp(nombre) }).getAttribute("aria-checked");

(async () => {
  const navegador = await c.abrirNavegador();

  // 1. Inicio: la invitación (sin chocar con la de Face ID) y «Activar» con un toque
  const p = await paginaConPush(navegador);
  await c.entrar(p, "dueno@demo.com");
  await p.evaluate((u) => localStorage.setItem(`trakroad_oferta_llave:${u}`, String(Date.now())), DUENO);
  await p.goto(`${c.APP}/`);
  await c.texto(p);
  const oferta = p.locator("section[aria-label='Activar notificaciones']");
  await oferta.waitFor();
  c.ok((await oferta.innerText()).includes("¿Querés que te avisemos cuando te deben plata?"), "Inicio invita a activar las notificaciones");
  await p.screenshot({ path: `${c.CAPTURAS}/48-oferta-375.png` });
  await oferta.getByRole("button", { name: "Activar" }).click();
  await p.locator("[role=status]:has-text('Listo')").waitFor();
  c.ok(c.sql(`select count(*) from public.suscripciones_push where user_id = '${DUENO}' and endpoint = '${ENDPOINT}' and baja_en is null`) === "1", "Queda registrado este celular");

  // 2. Más → Notificaciones
  await p.goto(`${c.APP}/mas`);
  await c.texto(p);
  await Promise.all([p.waitForURL(/\/mas\/notificaciones/), p.getByRole("link", { name: /Notificaciones/ }).click()]);
  let t = await c.texto(p);
  c.ok(t.includes("Activas en este celular"), "Este dispositivo: activas");
  c.ok((await activa(p, "Resumen de cobros")) === "true" && (await activa(p, "Mañana sale un viaje")) === "true", "El dueño arranca con el resumen y los viajes");
  c.ok((await activa(p, "No mostrar montos")) === "true" && t.includes("Tenés cobros pendientes de 3 clientes") && !t.includes("$ 4.600.000"), "El dueño arranca sin ver la plata");
  c.ok(
    (await activa(p, "Entró un pago")) === "true" && (await activa(p, "Auto entregado")) === "true" && (await activa(p, "Mantenimiento")) === "true",
    "El dueño arranca con pagos, entregas y mantenimiento",
  );
  c.ok(t.includes("Entró un pago") && t.includes("De Juan Pérez") && t.includes("Viaje V-0012: auto entregado") && t.includes("Mosquito 1: RTO / VTV vence en 10 días"), "Cómo se ven: pago (sin plata), entrega y mantenimiento");
  c.ok(await c.sinScrollHorizontal(p), "Sin scroll horizontal a 375 px");
  await p.screenshot({ path: `${c.CAPTURAS}/48-notificaciones-375.png`, fullPage: true });

  // 3. Cambios con guardado automático
  await p.getByRole("switch", { name: /No mostrar montos/ }).click();
  await p.locator("[role=status]:has-text('Guardado')").waitFor();
  c.ok(c.sql(`select ocultar_montos from public.preferencias_notificacion where user_id = '${DUENO}'`) === "f", "Apagar «No mostrar montos» queda guardado");
  t = await c.texto(p);
  c.ok(t.includes("Te deben $ 4.600.000 de 3 clientes · 1 vencido"), "El ejemplo ahora muestra la plata");
  c.ok(t.includes("$ 1.250.000 de Juan Pérez"), "El ejemplo del pago también muestra la plata");
  await p.getByRole("switch", { name: /Entró un pago/ }).click();
  await p.locator("[role=status]:has-text('Guardado')").waitFor();
  for (let i = 0; i < 20 && c.sql(`select pagos from public.preferencias_notificacion where user_id = '${DUENO}'`) !== "f"; i++) await p.waitForTimeout(150);
  c.ok(c.sql(`select pagos from public.preferencias_notificacion where user_id = '${DUENO}'`) === "f", "Apagar «Entró un pago» queda guardado");
  c.ok(!(await c.texto(p)).includes("$ 1.250.000 de Juan Pérez"), "…y su ejemplo desaparece");
  await p.getByRole("switch", { name: /Entró un pago/ }).click();
  await p.locator("[role=status]:has-text('Guardado')").waitFor();
  await p.getByRole("combobox", { name: "Silencio desde" }).selectOption("23");
  await p.locator("[role=status]:has-text('Guardado')").waitFor();
  for (let i = 0; i < 20 && c.sql(`select silencio_desde from public.preferencias_notificacion where user_id = '${DUENO}'`) !== "23"; i++) await p.waitForTimeout(150);
  c.ok(c.sql(`select silencio_desde from public.preferencias_notificacion where user_id = '${DUENO}'`) === "23", "El silencio queda guardado");
  c.ok(c.sql(`select count(*) from public.auditoria where tabla = 'preferencias_notificacion'`) !== "0", "Los cambios quedan en la auditoría");

  // 3b. Sin conexión: el interruptor vuelve atrás y avisa (no queda mostrando algo que no se guardó)
  await p.context().setOffline(true);
  await p.getByRole("switch", { name: /Mañana sale un viaje/ }).click();
  await p.locator("[role=alert]:has-text('No se pudo guardar')").waitFor();
  c.ok((await activa(p, "Mañana sale un viaje")) === "true", "Sin conexión: el interruptor vuelve a como estaba");
  await p.context().setOffline(false);
  c.ok(c.sql(`select proximo_viaje from public.preferencias_notificacion where user_id = '${DUENO}'`) === "t", "…y en la base sigue igual");

  // 3c. Un silencio que tapa la hora del aviso lo advierte
  await p.getByRole("combobox", { name: "Silencio desde" }).selectOption("18");
  await p.locator("[role=alert]:has-text('Con este horario no te llega el aviso de los viajes de mañana')").waitFor();
  c.ok(true, "Avisa que con ese silencio no llega el aviso de los viajes");
  await p.getByRole("combobox", { name: "Silencio desde" }).selectOption("23");
  await p.locator("[role=status]:has-text('Guardado')").waitFor();

  // 4. «Probar» sin claves en el servidor avisa y no rompe
  await p.getByRole("button", { name: "Mandarme una de prueba" }).click();
  await p.locator("[role=alert]:has-text('todavía no están configuradas')").waitFor();
  c.ok(true, "«Probar» sin configurar avisa que falta configurar");

  // 5. Desactivar y volver a activar
  await p.getByRole("button", { name: "Desactivar en este celular" }).click();
  await p.getByRole("button", { name: /Activar notificaciones en este celular/ }).waitFor();
  c.ok(c.sql(`select count(*) from public.suscripciones_push where user_id = '${DUENO}' and baja_en is null`) === "0", "Desactivar da de baja este celular");
  await p.getByRole("button", { name: /Activar notificaciones en este celular/ }).click();
  await p.getByText("Activas en este celular").waitFor();
  c.ok(c.sql(`select count(*) from public.suscripciones_push where user_id = '${DUENO}' and baja_en is null`) === "1", "Se vuelve a activar (la misma fila, sin duplicar)");
  c.ok(c.sql(`select count(*) from public.suscripciones_push where endpoint = '${ENDPOINT}'`) === "1", "Una sola fila por dispositivo");

  // 6. Cerrar sesión da de baja este celular
  await p.goto(`${c.APP}/mas`);
  await c.texto(p);
  await Promise.all([p.waitForURL(/login/), p.click("button:has-text('Cerrar sesión')")]);
  c.ok(c.sql(`select count(*) from public.suscripciones_push where user_id = '${DUENO}' and baja_en is null`) === "0", "Al cerrar sesión, el celular deja de recibir avisos de esa cuenta");
  c.ok((await p.evaluate(() => localStorage.getItem("__sub"))) === null, "…y el navegador suelta la suscripción");

  // 7. Administrativo: arranca sin el resumen de plata; en este celular (ya usado) aparece inactivo
  await c.entrar(p, "administra@demo.com");
  await p.goto(`${c.APP}/mas/notificaciones`);
  t = await c.texto(p);
  c.ok((await activa(p, "Resumen de cobros")) === "false" && (await activa(p, "Mañana sale un viaje")) === "true" && (await activa(p, "No mostrar montos")) === "false", "El administrativo arranca solo con los viajes y con los montos visibles");
  c.ok(
    (await activa(p, "Entró un pago")) === "false" && (await activa(p, "Auto entregado")) === "true" && (await activa(p, "Mantenimiento")) === "true",
    "El administrativo arranca sin los pagos (los registra él) y con entregas y mantenimiento",
  );
  c.ok(t.includes("Activar notificaciones en este celular"), "La suscripción de otro usuario no cuenta como suya");
  await p.getByRole("button", { name: /Activar notificaciones en este celular/ }).click();
  await p.getByText("Activas en este celular").waitFor();
  c.ok(c.sql(`select user_id from public.suscripciones_push where endpoint = '${ENDPOINT}'`) === ADMIN, "El mismo celular pasa al administrativo");

  // 8. Permiso bloqueado: muestra cómo habilitarlo
  const bloq = await paginaConPush(navegador, { respuesta: "denied" });
  await c.entrar(bloq, "dueno@demo.com");
  await bloq.goto(`${c.APP}/mas/notificaciones`);
  await c.texto(bloq);
  await bloq.getByRole("button", { name: /Activar notificaciones en este celular/ }).click();
  await bloq.getByRole("button", { name: "Ya lo habilité" }).waitFor();
  c.ok((await c.texto(bloq)).includes("están bloqueadas"), "Bloqueadas: explica cómo habilitarlas");

  // 9. iPhone sin instalar: invita a instalar
  const iph = await paginaConPush(navegador, { iphone: true });
  await c.entrar(iph, "dueno@demo.com");
  await iph.goto(`${c.APP}/mas/notificaciones`);
  t = await c.texto(iph);
  await iph.getByText("En iPhone, las notificaciones andan solo con TrakRoad instalada").waitFor();
  c.ok((await iph.getByRole("link", { name: /Instalar TrakRoad/ }).count()) === 1, "iPhone sin instalar: botón para instalar");
  await iph.goto(`${c.APP}/`);
  await c.texto(iph);
  c.ok((await iph.locator("section[aria-label='Activar notificaciones']").count()) === 0, "iPhone sin instalar: Inicio no invita");

  // 10. A 1280 px
  const compu = await paginaConPush(navegador, { ancho: 1280 });
  await c.entrar(compu, "dueno@demo.com");
  await compu.goto(`${c.APP}/mas/notificaciones`);
  t = await c.texto(compu);
  c.ok(t.includes("Activar notificaciones en esta computadora"), "En la compu dice «esta computadora»");
  await compu.screenshot({ path: `${c.CAPTURAS}/48-notificaciones-1280.png`, fullPage: true });

  // 11. Empresa con la funcionalidad apagada: ni en el menú, ni la pantalla, ni la invitación
  const otra = await paginaConPush(navegador);
  c.sql(`insert into public.funciones_empresa (empresa_id, funcion, activa, cambiado_por) values ('${OTRA}', 'notificaciones', false, '${DUENO}')`);
  await c.entrar(otra, "otra@demo.com");
  await otra.goto(`${c.APP}/mas`);
  await c.texto(otra);
  c.ok((await otra.getByRole("link", { name: /Notificaciones/ }).count()) === 0, "Apagada: no aparece en Más");
  await otra.goto(`${c.APP}/mas/notificaciones`);
  c.ok((await c.texto(otra)).includes("no están disponibles"), "Apagada: la pantalla avisa que no está disponible");
  await otra.goto(`${c.APP}/`);
  await c.texto(otra);
  c.ok((await otra.locator("section[aria-label='Activar notificaciones']").count()) === 0, "Apagada: Inicio no invita");

  for (const pg of [p, bloq, iph, compu, otra]) c.ok(pg.errores.length === 0, `Sin errores de JavaScript (${pg.errores.join(" | ") || "ninguno"})`);
  await navegador.close();
  c.terminar();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
