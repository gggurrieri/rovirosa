// «Ayuda para entrar» (/ayuda): pública, sin sesión. Temas fijos con pasos (no es un chat), link
// desde el ingreso, el registro, recuperar y el bloqueo; se mide solo el tema y «¿te sirvió?».
const c = require("./comun.cjs");
const { TEMAS } = { TEMAS: ["entrar", "contrasena", "faceid", "bloqueo", "alta", "mail", "chofer", "instalar", "empresa"] };
const GABI = "aaaaaaaa-0000-4000-8000-000000000001";
const contar = (where = "true") => Number(c.sql(`select count(*) from public.consultas_ayuda where ${where}`).trim());

(async () => {
  const navegador = await c.abrirNavegador();
  const cel = await c.nuevaPagina(navegador);
  const errores = [];
  cel.on("pageerror", (e) => errores.push(e.message));

  // 1. Desde el ingreso, sin sesión
  await cel.goto(`${c.APP}/login`);
  await Promise.all([cel.waitForURL(/\/ayuda\?desde=login$/), cel.click("a:has-text('¿Necesitás ayuda para entrar?')")]);
  let t = await c.texto(cel);
  c.ok(t.includes("¿En qué te ayudamos?") && t.includes("Se me bloqueó la pantalla") && t.includes("Soy chofer"), "La ayuda lista los temas sin pedir sesión");
  c.ok((await cel.locator("input, textarea").count()) === 0, "Ningún campo de texto: no es un chat ni pide datos");
  c.ok(await c.sinScrollHorizontal(cel), "Ayuda sin scroll horizontal a 375 px");
  c.ok(contar() === 0, "Abrir la lista no se mide");
  await cel.screenshot({ path: `${c.CAPTURAS}/56-ayuda-375.png`, fullPage: true });

  // 2. Un tema: pasos, acciones y se anota solo el tema y desde dónde
  await Promise.all([cel.waitForURL(/\/ayuda\/contrasena\?desde=login$/), cel.click("a:has-text('Olvidé mi contraseña')")]);
  t = await c.texto(cel);
  c.ok(t.includes("El link vence en una hora") && t.includes("¿Te sirvió?"), "El tema muestra los pasos y «¿Te sirvió?»");
  c.ok(contar("tema = 'contrasena' and desde = 'login'") === 1, "Se anota el tema y desde dónde se llegó");
  await cel.screenshot({ path: `${c.CAPTURAS}/56-tema-375.png`, fullPage: true });
  await Promise.all([cel.waitForURL(/\/recuperar$/), cel.click("a:has-text('Elegir una contraseña nueva')")]);
  c.ok(true, "«Elegir una contraseña nueva» lleva a recuperar");

  // 3. ¿Te sirvió? Sí → gracias (sin contar otra apertura); No → lista con sugerencia
  await cel.goto(`${c.APP}/ayuda/mail?desde=recuperar`);
  await Promise.all([cel.waitForURL(/sirvio=si/), cel.click("button:has-text('Sí, gracias')")]);
  t = await c.texto(cel);
  c.ok(t.includes("Gracias por avisar") && contar("tema = 'mail' and voto = 'si'") === 1 && contar("tema = 'mail'") === 1, "«Sí» queda anotado una vez y agradece");
  await cel.goto(`${c.APP}/ayuda/entrar`);
  await Promise.all([cel.waitForURL(/\/ayuda\?otro=1/), cel.click("button:has-text('No, ver otro tema')")]);
  c.ok((await c.texto(cel)).includes("Elegí otro tema") && contar("tema = 'entrar' and voto = 'no' and desde = 'directo'") === 1, "«No» vuelve a la lista con una sugerencia");

  // 4. Links directos, tema inexistente y voto sin clave
  await cel.goto(`${c.APP}/ayuda?tema=bloqueo`);
  c.ok(/\/ayuda\/bloqueo$/.test(cel.url()), "/ayuda?tema=bloqueo abre el tema");
  await cel.goto(`${c.APP}/ayuda/precios`);
  c.ok(/\/ayuda\?noexiste=1$/.test(cel.url()) && (await c.texto(cel)).includes("Ese tema no existe"), "Un tema que no existe vuelve a la lista con aviso");
  const antes = contar("voto is not null");
  const r = await fetch(`${c.APP}/ayuda/votar`, {
    method: "POST", redirect: "manual",
    headers: { origin: c.APP, "content-type": "application/x-www-form-urlencoded" },
    body: "tema=bloqueo&util=no&clave=00000000-0000-4000-8000-000000000000",
  });
  c.ok(r.status === 303 && contar("voto is not null") === antes, "Un voto con una clave inventada no anota nada");

  // 5. Todos los temas abren sin errores y la lista de la base coincide
  for (const tema of TEMAS) {
    const resp = await cel.goto(`${c.APP}/ayuda/${tema}`);
    if (resp.status() !== 200) c.ok(false, `El tema ${tema} abre`);
  }
  c.ok(contar("en > now() - interval '1 hour'") >= TEMAS.length + 3, "Los 9 temas abren y se anotan");

  // 6. Computadora: lista a la izquierda con el tema marcado
  const pc = await c.nuevaPagina(navegador, { ancho: 1280 });
  await pc.goto(`${c.APP}/ayuda/bloqueo`);
  c.ok((await pc.getAttribute("a[aria-current=page]", "href"))?.startsWith("/ayuda/bloqueo"), "A 1280 px la lista queda al costado con el tema marcado");
  c.ok(await c.sinScrollHorizontal(pc), "Ayuda sin scroll horizontal a 1280 px");
  await pc.screenshot({ path: `${c.CAPTURAS}/56-ayuda-1280.png` });

  // 7. Links desde registro y recuperar
  await cel.goto(`${c.APP}/registro`);
  await Promise.all([cel.waitForURL(/\/ayuda\/alta\?desde=registro$/), cel.click("a:has-text('¿Necesitás ayuda?')")]);
  c.ok((await c.texto(cel)).includes("A TrakRoad se entra con invitación"), "Desde Crear usuario abre «¿Cómo me doy de alta?»");

  // 8. Con sesión (como desde el bloqueo): la ayuda se ve igual y no manda a Inicio
  const conSesion = await c.nuevaPagina(navegador);
  await c.entrar(conSesion, "dueno@demo.com");
  await conSesion.goto(`${c.APP}/ayuda/bloqueo?desde=desbloquear`);
  t = await c.texto(conSesion);
  c.ok(/\/ayuda\/bloqueo/.test(conSesion.url()) && t.includes("Volver a desbloquear") && !t.includes("Viajes"), "Con sesión, la ayuda se ve igual y no muestra datos");
  c.ok(contar("desde = 'desbloquear' and tema = 'bloqueo'") === 1, "Desde el bloqueo queda anotado como «desbloquear»");

  // 8b. Sin venir del bloqueo no ofrece «Volver a desbloquear»; desde el bloqueo vuelve a la pantalla donde estaba
  await cel.goto(`${c.APP}/ayuda/bloqueo?desde=login`);
  c.ok(!(await c.texto(cel)).includes("Volver a desbloquear"), "Sin venir del bloqueo, no ofrece «Volver a desbloquear»");
  await conSesion.goto(`${c.APP}/ayuda/bloqueo?desde=desbloquear&volver=${encodeURIComponent("/cobros")}`);
  c.ok((await conSesion.getAttribute("main a:has-text('Volver a desbloquear')", "href")) === "/desbloquear?volver=%2Fcobros", "«Volver a desbloquear» vuelve a la pantalla donde estaba");
  await conSesion.goto(`${c.APP}/ayuda/bloqueo?desde=desbloquear&volver=${encodeURIComponent("https://otro-sitio.com")}`);
  c.ok((await conSesion.getAttribute("main a:has-text('Volver a desbloquear')", "href")) === "/desbloquear", "Un «volver» a otro sitio se descarta");

  // 9. Soporte ve el resumen en Backoffice → Asistente
  c.sql(`insert into public.admins_plataforma (user_id) values ('${GABI}')`);
  await c.entrarConFaceID(conSesion);
  await conSesion.goto(`${c.APP}/plataforma?vista=asistente`);
  t = await c.texto(conSesion);
  c.ok(t.includes("Ayuda para entrar (sin login)") && t.includes("Olvidé mi contraseña") && t.includes("Recuperar contraseña"), "Soporte ve qué temas se abren y desde dónde");

  // 10. Desde el bloqueo, «Entrar con email y contraseña» cierra la sesión (no vuelve a Face ID en círculo)
  await conSesion.goto(`${c.APP}/ayuda/faceid?desde=desbloquear`);
  await Promise.all([conSesion.waitForURL(/\/login\?salida=1$/), conSesion.click("main button:has-text('Entrar con email y contraseña')")]);
  await conSesion.goto(`${c.APP}/`);
  c.ok(/\/login/.test(conSesion.url()), "Desde el bloqueo, «Entrar con email y contraseña» cierra la sesión y va al ingreso");

  c.ok(errores.length === 0, `Sin errores de JavaScript ${errores.join(" | ")}`);
  await navegador.close();
  c.terminar();
})();
