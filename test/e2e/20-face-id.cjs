// Face ID: activar la llave, entrar sin contraseña, bloqueo por inactividad y "Mis llaves".
// El "Face ID" es el autenticador virtual de Chromium (como un celular que siempre reconoce a su dueño).
const c = require("./comun.cjs");


async function conFaceID(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
  // false = el Face ID no reconoce a la persona (o el iPhone frena el pedido automático)
  return (reconoce) => cdp.send("WebAuthn.setUserVerified", { authenticatorId, isUserVerified: reconoce });
}

(async () => {
  const navegador = await c.abrirNavegador();
  const cel = await c.nuevaPagina(navegador);
  const reconoce = await conFaceID(cel);

  // 1. Sin llave en el equipo, el login es el de siempre
  await cel.goto(`${c.APP}/login`);
  await cel.waitForLoadState("networkidle");
  c.ok((await cel.locator("button:has-text('Entrar con')").count()) === 0, "Equipo sin llave: el login no muestra \"Entrar con Face ID\"");

  // 2. Después de entrar con contraseña, Inicio ofrece activar Face ID; un toque y queda
  await c.entrar(cel, "dueno@demo.com");
  const oferta = cel.locator("section[aria-label='Activar Face ID']");
  await oferta.waitFor();
  c.ok((await oferta.innerText()).includes("no guarda tu cara ni tu huella"), "Inicio ofrece activar Face ID y aclara que no se guardan datos de la cara");
  await cel.screenshot({ path: `${c.CAPTURAS}/faceid-1-oferta.png` });
  await oferta.locator("button:has-text('Activar')").click();
  await cel.waitForSelector("[role=status]:has-text('Listo')");
  c.ok(true, "Activar: un toque y el equipo queda con su llave");

  // 3. Mis llaves: la de este equipo, con nombre
  await cel.goto(`${c.APP}/mas`);
  await Promise.all([cel.waitForURL(/mas\/seguridad/), cel.click("a:has-text('Face ID y bloqueo')")]);
  const lista = cel.locator("section[aria-label='Mis llaves de acceso']");
  await lista.locator("li").first().waitFor();
  c.ok((await lista.locator("li").count()) === 1 && (await lista.innerText()).includes("(este equipo)"), "Más → Face ID y bloqueo lista la llave de este equipo");

  // 4. Cerrar sesión y volver a entrar con Face ID, sin contraseña
  await cel.goto(`${c.APP}/mas`);
  await Promise.all([cel.waitForURL(/login/), cel.click("button:has-text('Cerrar sesión')")]);
  const boton = cel.locator("button:has-text('Entrar con')");
  await boton.waitFor();
  await cel.screenshot({ path: `${c.CAPTURAS}/faceid-2-login.png` });
  const antes = Date.now();
  await Promise.all([cel.waitForURL((u) => u.pathname === "/"), boton.click()]);
  await c.texto(cel);
  c.ok((await c.texto(cel)).includes("Por cobrar"), `Entrar con Face ID: un toque y está en Inicio (${Date.now() - antes} ms)`);
  c.ok((await cel.locator("section[aria-label='Activar Face ID']").count()) === 0, "Con la llave activada, ya no ofrece activarla");

  // 4b. Al abrir el login (sin venir de "Cerrar sesión"), Face ID se pide solo: cero toques
  await cel.goto(`${c.APP}/mas`);
  await Promise.all([cel.waitForURL(/login/), cel.click("button:has-text('Cerrar sesión')")]);
  await Promise.all([cel.waitForURL((u) => u.pathname === "/", { timeout: 15000 }), cel.goto(`${c.APP}/login`)]);
  c.ok((await c.texto(cel)).includes("Por cobrar"), "Abrir el login en un equipo con Face ID entra solo, sin tocar nada");

  // 5. Bloqueo: con la app abierta y sin tocarla 5 minutos, pide Face ID y no muestra montos.
  //    (El reloj del navegador se adelanta: la prueba no espera 5 minutos de verdad.)
  await cel.clock.install();
  await cel.reload();
  await c.texto(cel);
  const bloqueo = cel.locator("[role=dialog][aria-label='TrakRoad bloqueado']");
  await cel.clock.fastForward("04:30");
  c.ok((await bloqueo.count()) === 0, "Con 4 minutos y medio sin uso, no se bloquea");
  await reconoce(false); // el pedido automático falla: queda la pantalla de bloqueo con su botón
  await cel.clock.fastForward("01:00");
  await bloqueo.waitFor();
  const oculto = async () => (await cel.evaluate(() => getComputedStyle(document.querySelector("main")).visibility)) === "hidden";
  c.ok(await oculto(), "Pasados 5 minutos sin uso se bloquea: la pantalla tapa todo y los montos quedan ocultos");
  await cel.screenshot({ path: `${c.CAPTURAS}/faceid-3-bloqueo.png` });

  // Si la vuelve a abrir bloqueada, sigue bloqueada desde el primer instante
  const pedidosLlave = [];
  const anotar = (r) => /passkeys\/authentication|\/desbloquear\/(llave|confirmar)/.test(r.url()) && pedidosLlave.push(new URL(r.url()).pathname);
  cel.on("request", anotar);
  await cel.reload();
  c.ok(await oculto(), "Al volver a abrirla, los montos están ocultos antes de cargar nada");
  await bloqueo.waitFor();
  await reconoce(true);
  // Mientras entra, la pantalla muestra que está trabajando (ruedita y "Entrando…")
  await cel.route("**/desbloquear/llave", async (r) => {
    await new Promise((listo) => setTimeout(listo, 1500));
    await r.continue();
  });
  await bloqueo.locator("button:has-text('Desbloquear')").click();
  await bloqueo.locator("[role=status]:has-text('Entrando…')").waitFor({ timeout: 5000 });
  await cel.screenshot({ path: `${c.CAPTURAS}/faceid-4-entrando.png` });
  c.ok(true, "Después de Face ID, la pantalla muestra \"Entrando…\" con la ruedita");
  await bloqueo.waitFor({ state: "detached" });
  await cel.unroute("**/desbloquear/llave");
  c.ok(!(await oculto()), "Si el pedido automático no anduvo: un toque en \"Desbloquear\" y vuelve a Inicio");
  cel.off("request", anotar);
  // Más rápido: el desafío se pide apenas abre (antes de cargar la app) y se usa en el pedido
  // automático; si ese falla, el toque reusa el mismo (va directo a Face ID). Verificar y desbloquear es un solo viaje al servidor.
  const opciones = pedidosLlave.filter((u) => u.endsWith("/authentication/options")).length;
  c.ok(
    opciones === 1 && pedidosLlave.filter((u) => u === "/desbloquear/llave").length === 1 && !pedidosLlave.some((u) => u.endsWith("/verify") || u.endsWith("/confirmar")),
    `El desafío se pide al abrir y se verifica en un solo viaje al servidor (${pedidosLlave.join(", ")})`,
  );

  // 5b. Con Face ID disponible, el bloqueo pide Face ID solo y se desbloquea sin tocar nada
  await cel.evaluate(() => {
    window.__seBloqueo = false;
    new MutationObserver(() => {
      if (document.documentElement.dataset.bloqueado) window.__seBloqueo = true;
    }).observe(document.documentElement, { attributes: true });
  });
  await cel.clock.fastForward("06:00");
  await cel.waitForFunction(() => window.__seBloqueo && !document.documentElement.dataset.bloqueado);
  c.ok(!(await oculto()), "Pasados 5 minutos se bloquea y Face ID la desbloquea solo, sin tocar nada");

  // 6. El dueño pone "Nunca": ya no se bloquea
  await cel.goto(`${c.APP}/mas/seguridad`);
  await cel.selectOption("select[name=dueno]", "0");
  await Promise.all([cel.waitForURL(/guardado=1/), cel.click("form button:has-text('Guardar')")]);
  c.ok(c.sql("select bloqueo_minutos_dueno from public.empresas where id = '00000000-0000-4000-8000-000000000001'") === "0", "El dueño cambia el bloqueo a \"Nunca\"");
  await cel.goto(`${c.APP}/`);
  await c.texto(cel);
  await cel.clock.fastForward("01:00:00");
  c.ok((await bloqueo.count()) === 0, "Con \"Nunca\", una hora sin uso no bloquea");
  c.sql("update public.empresas set bloqueo_minutos_dueno = 5 where id = '00000000-0000-4000-8000-000000000001'");

  // 7. Desde el bloqueo se puede entrar con la contraseña (por ejemplo, si el Face ID falla)
  await cel.goto(`${c.APP}/`);
  await c.texto(cel);
  await reconoce(false);
  await cel.clock.fastForward("06:00");
  await bloqueo.waitFor();
  await Promise.all([cel.waitForURL(/login/), bloqueo.locator("button:has-text('Entrar con email y contraseña')").click()]);
  await c.entrar(cel, "dueno@demo.com"); // el Face ID sigue sin reconocer: entra con la contraseña
  await c.texto(cel);
  await reconoce(true);
  c.ok((await bloqueo.count()) === 0 && !(await oculto()), "Entrar con la contraseña desde el bloqueo deja usar la app (no se vuelve a bloquear al toque)");

  // 8b. El bloqueo también lo aplica el servidor: con el tiempo vencido, escribir una dirección
  //     (o pedir una descarga) no muestra nada: manda a desbloquear y después vuelve ahí.
  // La app la arma apenas carga (pedido en segundo plano): se espera hasta 5 segundos
  let tr;
  for (let i = 0; i < 25 && !tr; i++) {
    tr = (await cel.context().cookies()).find((k) => k.name === "tr_bloqueo");
    if (!tr) await new Promise((r) => setTimeout(r, 200));
  }
  c.ok(!!tr && tr.httpOnly, "Con llave en el equipo, el servidor lleva la cuenta del bloqueo (cookie que la página no puede leer)");
  if (tr) {
    // Reemplaza la cookie (no agrega otra con el mismo nombre) con la última actividad hace N minutos
    const ponerActividad = async (minutosAtras) => {
      const actual = (await cel.context().cookies()).find((k) => k.name === "tr_bloqueo");
      const [u, m] = actual.value.split(".");
      await cel.context().clearCookies({ name: "tr_bloqueo" });
      await cel.context().addCookies([{ name: "tr_bloqueo", value: `${u}.${m}.${Date.now() - minutosAtras * 60_000}`, url: c.APP, httpOnly: true, sameSite: "Lax" }]);
    };
    // Fuera de la app, así ningún pedido de fondo renueva la actividad mientras se prueba
    await cel.goto("about:blank");
    await ponerActividad(10);
    const exportar = await cel.request.get(`${c.APP}/viajes/exportar`, { maxRedirects: 0 });
    c.ok(exportar.status() === 307 && (exportar.headers().location ?? "").includes("/desbloquear"), "Bloqueado: exportar viajes no descarga nada (va a desbloquear)");
    await cel.goto(`${c.APP}/cobros`);
    c.ok(cel.url().includes("/desbloquear?volver=%2Fcobros"), "Bloqueado: escribir /cobros lleva a la pantalla de desbloqueo");
    await cel.waitForURL((u) => u.pathname === "/cobros", { timeout: 15000 });
    c.ok((await c.texto(cel)).includes("Quién me debe"), "Face ID desbloquea solo y vuelve a Cobros");
    // Usándola sin pedir páginas (leyendo, completando un formulario): el aviso renueva la actividad
    const vencer = ponerActividad;
    // (desde fuera de la app: sin pedidos en curso que pisen la cookie que arma la prueba)
    await cel.goto("about:blank");
    await vencer(4.5);
    const latido = (await cel.request.post(`${c.APP}/desbloquear/latido`)).status();
    const ts = Number((await cel.context().cookies()).find((k) => k.name === "tr_bloqueo").value.split(".")[2]);
    c.ok(latido === 200 && Date.now() - ts < 60_000, "Mientras se usa la app sin cambiar de página, el aviso de actividad la mantiene desbloqueada");
    await vencer(10);
    c.ok((await cel.request.post(`${c.APP}/desbloquear/latido`)).status() === 423, "Con el tiempo vencido, el aviso de actividad no la desbloquea");

    // Bloqueada en el servidor y sin Face ID: "Entrar con email y contraseña" igual funciona
    await reconoce(false);
    await cel.goto(`${c.APP}/cobros`);
    await cel.waitForURL(/desbloquear/);
    await Promise.all([cel.waitForURL(/\/login/), cel.click("button:has-text('Entrar con email y contraseña')")]);
    c.ok(cel.url().includes("/login?salida=1"), "Bloqueada y sin Face ID: \"Entrar con email y contraseña\" lleva al login");
    await c.entrar(cel, "dueno@demo.com");
    c.ok((await c.texto(cel)).includes("Por cobrar"), "Con la contraseña vuelve a entrar sin quedar bloqueada");
    await reconoce(true);

    const forzar = await cel.evaluate(() => fetch("/desbloquear/armar", { method: "POST", body: JSON.stringify({ conLlave: false }) }).then((r) => r.status));
    c.ok(forzar === 200, "Desbloqueada, el equipo puede avisar que ya no tiene llave");
    await cel.evaluate(() => fetch("/desbloquear/armar", { method: "POST", body: JSON.stringify({ conLlave: true }) }));
  }

  // 9. Quitar la llave (por ejemplo, la de un celular perdido)
  await cel.goto(`${c.APP}/mas/seguridad`);
  await cel.locator("section[aria-label='Mis llaves de acceso']").locator("li").first().waitFor();
  cel.once("dialog", (d) => d.accept());
  await cel.locator("section[aria-label='Mis llaves de acceso']").locator("button:has-text('Quitar')").click();
  await cel.waitForSelector("[role=status]:has-text('Llave quitada')");
  c.ok((await cel.locator("section[aria-label='Mis llaves de acceso']").locator("li").count()) === 0, "Quitar la llave la saca de la lista");
  await cel.goto(`${c.APP}/mas`);
  await Promise.all([cel.waitForURL(/login/), cel.click("button:has-text('Cerrar sesión')")]);
  await cel.waitForLoadState("networkidle");
  c.ok((await cel.locator("button:has-text('Entrar con')").count()) === 0 && (await cel.evaluate(() => localStorage.getItem("trakroad_equipo_con_llave"))) === null,
    "Sin llave, el login vuelve a ser con email y contraseña");

  // 10. "Ahora no": la oferta no vuelve a aparecer
  const otro = await c.nuevaPagina(navegador, { ancho: 1280 });
  await conFaceID(otro);
  await c.entrar(otro, "dueno@demo.com");
  await otro.locator("section[aria-label='Activar Face ID'] button:has-text('Ahora no')").click();
  await otro.reload();
  await c.texto(otro);
  c.ok((await otro.locator("section[aria-label='Activar Face ID']").count()) === 0, "\"Ahora no\" esconde la oferta");

  // 11. Un equipo sin Face ID (sin autenticador) no ofrece nada ni se bloquea
  const sinFace = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(sinFace, "dueno@demo.com");
  await c.texto(sinFace);
  await sinFace.waitForTimeout(500);
  c.ok((await sinFace.locator("section[aria-label='Activar Face ID']").count()) === 0, "Un equipo sin Face ID ni huella no muestra la oferta");

  for (const p of [cel, otro, sinFace]) c.ok(p.errores.length === 0, `Sin errores de JavaScript ${p.errores.join(" ")}`);
  await navegador.close();
  c.terminar();
})();
