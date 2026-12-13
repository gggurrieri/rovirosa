// Computadora: menú lateral que se achica a una barra de íconos (☰), recuerda la elección y arranca
// achicado en notebooks chicas; el asistente es una ventana flotante abajo a la derecha (no ocupa todo
// el alto) y se puede agrandar; Notificaciones en dos columnas desde 1280 px. En el celular, nada cambia.
const c = require("./comun.cjs");

const caja = (page, sel) => page.locator(sel).first().boundingBox();

// Un administrativo de la empresa demo (como en la prueba 27)
c.sql(`insert into auth.users (id, email) values ('aaaaaaaa-0000-4000-8000-0000000000a5', 'administra@demo.com') on conflict do nothing`);
c.sql(`insert into public.perfiles (user_id, empresa_id, nombre, rol) values
  ('aaaaaaaa-0000-4000-8000-0000000000a5', '00000000-0000-4000-8000-000000000001', 'Administrativo demo', 'administrativo') on conflict do nothing`);

(async () => {
  const navegador = await c.abrirNavegador();

  // 1. 1280 px sin nada guardado: menú abierto
  const pc = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(pc, "dueno@demo.com");
  await pc.goto(`${c.APP}/mas/notificaciones`);
  await c.texto(pc);
  const boton = pc.locator("[data-menu-lateral] button[aria-expanded]");
  c.ok((await boton.getAttribute("aria-expanded")) === "true", "A 1280 px el menú arranca abierto");
  c.ok(Math.round((await caja(pc, "[data-menu-lateral]")).width) === 240, "Menú abierto: 240 px");

  // Notificaciones: con el menú abierto a 1280 px no entran dos columnas cómodas (una sola, angosta)
  const dosColumnas = async () => {
    const avisar = await caja(pc, "[aria-label='Qué avisar']");
    const comoSeVen = await caja(pc, "[aria-label='Cómo se ven']");
    return comoSeVen.x > avisar.x + avisar.width - 1 && comoSeVen.y < avisar.y + avisar.height;
  };
  c.ok(!(await dosColumnas()), "Notificaciones a 1280 px con el menú abierto: una columna");
  await pc.screenshot({ path: `${c.CAPTURAS}/49-notificaciones-menu-abierto-1280.png` });

  // 2. Achicar: barra de íconos, el contenido gana el ancho y queda guardado
  await boton.click();
  c.ok((await pc.locator("[data-menu-lateral] button[aria-expanded]").getAttribute("aria-label")) === "Abrir menú", "El botón pasa a «Abrir menú»");
  c.ok((await boton.getAttribute("aria-expanded")) === "false", "aria-expanded en false");
  c.ok(Math.round((await caja(pc, "[data-menu-lateral]")).width) === 64, "Menú achicado: 64 px");
  c.ok((await pc.evaluate(() => getComputedStyle(document.querySelector("[data-contenido-app]")).paddingLeft)) === "64px", "El contenido arranca a los 64 px");
  c.ok((await pc.evaluate(() => localStorage.getItem("trakroad.menu"))) === "cerrado", "Queda guardado en esta computadora");
  c.ok(await dosColumnas(), "Con el menú achicado, Notificaciones pasa a dos columnas");
  const nav = pc.locator("nav[aria-label='Secciones (computadora)']");
  c.ok((await nav.getByRole("link", { name: "Viajes", exact: true }).count()) === 1, "Achicado, cada link sigue teniendo su nombre para el lector de pantalla");
  await nav.getByRole("link", { name: "Viajes", exact: true }).hover();
  const globo = nav.locator("a[href='/viajes'] span[aria-hidden='true']");
  c.ok(await globo.isVisible(), "Al pasar el mouse aparece el nombre al lado del ícono");
  await pc.screenshot({ path: `${c.CAPTURAS}/49-notificaciones-menu-achicado-1280.png` });

  // 3. Al volver a entrar sigue achicado, desde el primer cuadro (sin parpadeo)
  await pc.goto(`${c.APP}/viajes`, { waitUntil: "domcontentloaded" });
  c.ok((await pc.evaluate(() => document.documentElement.dataset.menu)) === "cerrado", "Al cargar ya está achicado (lo pone el script antes de pintar)");
  await c.texto(pc);
  c.ok(Math.round((await caja(pc, "[data-menu-lateral]")).width) === 64, "Sigue achicado en otra pantalla");
  await pc.screenshot({ path: `${c.CAPTURAS}/49-viajes-menu-achicado-1280.png` });
  // Con el teclado: Enter sobre ☰ lo vuelve a abrir
  await pc.locator("[data-menu-lateral] button[aria-expanded]").focus();
  await pc.keyboard.press("Enter");
  c.ok(Math.round((await caja(pc, "[data-menu-lateral]")).width) === 240, "Con el teclado se vuelve a abrir");
  c.ok((await pc.evaluate(() => localStorage.getItem("trakroad.menu"))) === "abierto", "Y queda guardado abierto");

  // 4. Asistente: ventana flotante abajo a la derecha, no todo el alto; se agranda y se achica
  c.sql(`insert into public.admins_plataforma (user_id) values ('aaaaaaaa-0000-4000-8000-000000000001')`); // soporte ve el asistente
  await pc.goto(`${c.APP}/`);
  await c.texto(pc);
  await pc.getByRole("button", { name: "Preguntale a TrakRoad", exact: true }).click();
  const panel = pc.locator("#panel-asistente");
  let p = await panel.boundingBox();
  c.ok(Math.round(p.width) === 400 && Math.round(p.height) === 620, `Ventana de 400 × 620 (${Math.round(p.width)} × ${Math.round(p.height)})`);
  c.ok(Math.round(1280 - (p.x + p.width)) === 24 && Math.round(900 - (p.y + p.height)) === 24, "Abajo a la derecha, con margen");
  c.ok(p.y > 200, "No ocupa todo el alto: se ve la pantalla de arriba");
  await pc.screenshot({ path: `${c.CAPTURAS}/49-asistente-ventana-1280.png` });
  await panel.getByRole("button", { name: "Agrandar ventana" }).click();
  p = await panel.boundingBox();
  c.ok(Math.round(p.width) === 560 && Math.round(p.height) === 900 - 48, "Agrandada: 560 px de ancho y casi todo el alto");
  await pc.screenshot({ path: `${c.CAPTURAS}/49-asistente-grande-1280.png` });
  await panel.getByRole("button", { name: "Achicar ventana" }).click();
  c.ok(Math.round((await panel.boundingBox()).height) === 620, "Se vuelve a achicar");
  await pc.keyboard.press("Escape");
  c.ok(await panel.isHidden(), "Esc la cierra");
  // Agrandada, cerrar y volver a abrir: arranca chica de nuevo
  await pc.getByRole("button", { name: "Preguntale a TrakRoad", exact: true }).click();
  await panel.getByRole("button", { name: "Agrandar ventana" }).click();
  await panel.getByRole("button", { name: "Cerrar" }).click();
  await pc.getByRole("button", { name: "Preguntale a TrakRoad", exact: true }).click();
  c.ok(Math.round((await panel.boundingBox()).height) === 620, "Al volver a abrirla, arranca chica");
  await pc.keyboard.press("Escape");

  // 5. Notebook chica (1100 px) sin nada guardado: arranca achicado
  const chica = await c.nuevaPagina(navegador, { ancho: 1100 });
  await c.entrar(chica, "dueno@demo.com");
  await chica.goto(`${c.APP}/viajes`);
  await c.texto(chica);
  c.ok(Math.round((await caja(chica, "[data-menu-lateral]")).width) === 64, "A 1100 px el menú arranca achicado");
  c.ok(await c.sinScrollHorizontal(chica), "Sin scroll horizontal a 1100 px");
  // Desde el login (navegación interna, sin recargar) ya respeta el ancho
  const login = await c.nuevaPagina(navegador, { ancho: 1100 });
  await c.entrar(login, "dueno@demo.com");
  await c.texto(login);
  c.ok(Math.round((await caja(login, "[data-menu-lateral]")).width) === 64, "Recién entrado desde el login, a 1100 px ya está achicado");

  // 6. Celular: ni menú lateral ni botón ☰; el asistente sigue siendo el panel de abajo
  const cel = await c.nuevaPagina(navegador, { ancho: 375 });
  await c.entrar(cel, "dueno@demo.com");
  await cel.goto(`${c.APP}/mas/notificaciones`);
  await c.texto(cel);
  c.ok(await cel.locator("[data-menu-lateral]").isHidden(), "En el celular no hay menú lateral");
  c.ok(await c.sinScrollHorizontal(cel), "Sin scroll horizontal a 375 px");
  await cel.screenshot({ path: `${c.CAPTURAS}/49-notificaciones-375.png`, fullPage: true });
  await cel.goto(`${c.APP}/`);
  await c.texto(cel);
  await cel.getByRole("button", { name: "Preguntale a TrakRoad", exact: true }).click();
  const pCel = await cel.locator("#panel-asistente").boundingBox();
  c.ok(Math.round(pCel.width) === 375 && pCel.y < 30, "En el celular el asistente sigue ocupando la pantalla (deja lugar al teclado)");
  c.ok((await cel.getByRole("button", { name: "Agrandar ventana" }).isVisible()) === false, "En el celular no hay «Agrandar»");

  // 6. Más del administrativo en la computadora: sin el grupo vacío (todo lo suyo ya está en el menú lateral)
  const adm = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(adm, "administra@demo.com");
  await adm.goto(`${c.APP}/mas`);
  await c.texto(adm);
  c.ok(!(await adm.getByRole("region", { name: "Más herramientas" }).isVisible()), "Administrativo en la computadora: «Más herramientas» no se repite en Más (ya está en el menú lateral)");
  const [celu, salir] = [await caja(adm, "section[aria-label='Avisos y acceso']"), await caja(adm, "form:has(button:has-text('Cerrar sesión'))")];
  c.ok(Math.abs(celu.x - salir.x) < 2 && salir.y > celu.y, "Cerrar sesión queda debajo, en la misma columna");
  await adm.screenshot({ path: `${c.CAPTURAS}/49-mas-administrativo-1280.png` });
  // Más del dueño: dos columnas que arrancan a la misma altura («Avisos y acceso» a la izquierda, «Empresa» a la derecha)
  await pc.goto(`${c.APP}/mas`);
  await c.texto(pc);
  c.ok(!(await pc.getByRole("region", { name: "Más herramientas" }).isVisible()), "Dueño en la computadora: «Más herramientas» no se repite en Más");
  const [celuD, empresaD] = [await caja(pc, "section[aria-label='Avisos y acceso']"), await caja(pc, "section[aria-label='Empresa']")];
  c.ok(Math.abs(celuD.y - empresaD.y) < 2 && empresaD.x > celuD.x + celuD.width, "Dueño: «Avisos y acceso» y «Empresa» en dos columnas, a la misma altura");
  await pc.screenshot({ path: `${c.CAPTURAS}/49-mas-dueno-1280.png` });
  await cel.goto(`${c.APP}/mas`);
  c.ok(await cel.getByRole("region", { name: "Más herramientas" }).isVisible(), "En el celular está «Más herramientas» (Calendario, Gastos, Mantenimiento, Clientes)");

  for (const pg of [pc, chica, login, cel, adm]) c.ok(pg.errores.length === 0, `Sin errores de JavaScript (${pg.errores.join(" | ") || "ninguno"})`);
  await navegador.close();
  c.terminar();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
