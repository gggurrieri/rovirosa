// Menú en dos grupos y marca ✨ «Nuevo». En la compu, el menú lateral separa «Todos los días»
// (Inicio, Viajes, Cobros) de «Más herramientas». Una función lanzada o prendida hace poco lleva
// la marca hasta que la persona entra a su sección; en el celular, «Más» avisa con un punto y
// adentro marca la opción. Lo apagado no aparece.
const c = require("./comun.cjs");

const ROV = "00000000-0000-4000-8000-000000000001";
const DUENO = "aaaaaaaa-0000-4000-8000-000000000001";
const menu = (page) => page.locator("#menu-secciones");
const enlace = (page, nombre) => menu(page).getByRole("link", { name: new RegExp(`^${nombre}`) });

(async () => {
  const navegador = await c.abrirNavegador();
  // La empresa demo existe desde antes de los cambios (si no, nada es nuevo para ella)
  c.sql(`update public.empresas set creado_en = now() - interval '60 days' where id = '${ROV}'`);

  // 1. Compu: dos grupos con título, lo de todos los días arriba, sin marcas si no hay nada nuevo
  {
    const page = await c.nuevaPagina(navegador, { ancho: 1280 });
    await c.entrar(page, "dueno@demo.com");
    await c.texto(page);
    const grupos = menu(page).locator("ul");
    c.ok((await grupos.count()) === 2, "el menú tiene dos grupos");
    const primero = (await grupos.nth(0).innerText()).replace(/\s+/g, " ").trim();
    c.ok(primero === "Inicio Viajes Cobros", `«Todos los días»: Inicio, Viajes y Cobros (${primero})`);
    c.ok(await menu(page).getByText("Más herramientas").isVisible(), "el segundo grupo tiene título");
    c.ok((await menu(page).getByText("Nuevo").count()) === 0, "sin novedades no hay marcas");
    // Con el teclado se llega a las secciones
    await page.locator("button[aria-controls=menu-secciones]").focus();
    // Primero «Buscar auto» (arriba de las secciones), después Inicio
    await page.keyboard.press("Tab");
    c.ok(await page.evaluate(() => document.activeElement?.getAttribute("href") === "/buscar"), "con Tab se llega a Buscar auto");
    await page.keyboard.press("Tab");
    c.ok(await page.evaluate(() => document.activeElement?.getAttribute("href") === "/"), "con Tab se llega a Inicio");
    await page.context().close();
  }

  // 2. Se lanza Mantenimiento para todos y soporte le prende los avisos a Rovirosa
  c.sql(`update public.funciones set lanzada_en = now() where clave = 'mantenimiento'`);
  // Estaba apagada y soporte la prende (prender algo que ya estaba prendido no es novedad)
  c.sql(`insert into public.funciones_empresa (empresa_id, funcion, activa, cambiado_por) values ('${ROV}', 'notificaciones', false, '${DUENO}')
         on conflict (empresa_id, funcion) do update set activa = false, cambiado_en = now()`);
  c.sql(`update public.funciones_empresa set activa = true, cambiado_en = now() where empresa_id = '${ROV}' and funcion = 'notificaciones'`);
  c.sql(`update public.perfiles set creado_en = now() - interval '30 days' where empresa_id = '${ROV}'`);
  {
    const page = await c.nuevaPagina(navegador, { ancho: 1280 });
    await c.entrar(page, "dueno@demo.com");
    await c.texto(page);
    c.ok((await enlace(page, "Mantenimiento").innerText()).includes("Nuevo"), "Mantenimiento lleva ✨ Nuevo");
    c.ok(!(await enlace(page, "Gastos").innerText()).includes("Nuevo"), "Gastos no (no cambió)");
    // Los avisos están dentro de «Más»: el punto va en «Más»
    c.ok((await enlace(page, "Más").locator("span[title=Nuevo]").count()) === 1, "«Más» marca que adentro hay algo nuevo");
    c.ok(await c.sinScrollHorizontal(page), "1280: sin scroll horizontal");
    await page.screenshot({ path: `${c.CAPTURAS}/53-menu-1280.png` });

    // Entrar saca la marca en el momento, y queda guardado
    await enlace(page, "Mantenimiento").click();
    await page.waitForURL(/\/mantenimiento/);
    await c.texto(page);
    c.ok(!(await enlace(page, "Mantenimiento").innerText()).includes("Nuevo"), "al entrar, la marca se va");
    for (let i = 0; i < 20 && c.sql(`select count(*) from public.novedades_vistas where funcion = 'mantenimiento'`) !== "1"; i++) {
      await page.waitForTimeout(250);
    }
    c.ok(c.sql(`select count(*) from public.novedades_vistas where user_id = '${DUENO}' and funcion = 'mantenimiento'`) === "1", "queda registrado que la vio");
    await page.reload();
    await c.texto(page);
    c.ok(!(await enlace(page, "Mantenimiento").innerText()).includes("Nuevo"), "al recargar, no vuelve");

    // El menú achicado: el nombre y la marca siguen para el lector de pantalla
    await page.locator("button[aria-controls=menu-secciones]").click();
    c.ok((await enlace(page, "Más").innerText()).includes("Nuevo"), "achicado: «Más» sigue avisando");
    await page.locator("button[aria-controls=menu-secciones]").click();
    await page.context().close();
  }

  // 3. Celular: punto en «Más» de la barra, y adentro la opción marcada
  {
    const page = await c.nuevaPagina(navegador, { ancho: 375 });
    await c.entrar(page, "dueno@demo.com");
    await c.texto(page);
    const barraMas = page.locator("nav[data-barra-inferior]").getByRole("link", { name: /^Más/ });
    c.ok((await barraMas.innerText()).includes("hay algo nuevo") || (await barraMas.locator(".bg-amber-400").count()) === 1, "la barra marca «Más»");
    await barraMas.click();
    await page.waitForURL(/\/mas$/);
    const txt = await c.texto(page);
    c.ok(/más herramientas/i.test(txt), "«Más» arranca con «Más herramientas»");
    const avisos = page.getByRole("link", { name: /Notificaciones/ });
    c.ok((await avisos.innerText()).includes("Nuevo"), "Notificaciones lleva ✨ Nuevo");
    c.ok(!(await page.getByRole("link", { name: /^Mantenimiento/ }).innerText()).includes("Nuevo"), "Mantenimiento ya no (la vio en la compu)");
    c.ok(await c.sinScrollHorizontal(page), "375: sin scroll horizontal");
    await page.screenshot({ path: `${c.CAPTURAS}/53-mas-375.png` });
    await avisos.click();
    await page.waitForURL(/\/mas\/notificaciones/);
    await c.texto(page);
    c.ok((await barraMas.locator(".bg-amber-400").count()) === 0, "al entrar, el punto de «Más» se va");
    await page.context().close();
  }

  // 4. Lo apagado no aparece, aunque sea nuevo
  c.sql(`update public.funciones set lanzada_en = now() where clave = 'gastos'`);
  c.sql(`insert into public.funciones_empresa (empresa_id, funcion, activa, cambiado_por) values ('${ROV}', 'gastos', false, '${DUENO}')
         on conflict (empresa_id, funcion) do update set activa = false, cambiado_en = now()`);
  {
    const page = await c.nuevaPagina(navegador, { ancho: 1280 });
    await c.entrar(page, "dueno@demo.com");
    await c.texto(page);
    c.ok((await enlace(page, "Gastos").count()) === 0, "Gastos apagado: ni la sección ni la marca");
    await page.context().close();
  }

  // Dejar la base de prueba como estaba
  c.sql(`update public.funciones set lanzada_en = null where clave in ('mantenimiento', 'gastos')`);
  c.sql(`delete from public.funciones_empresa where empresa_id = '${ROV}' and funcion in ('gastos', 'notificaciones')`);
  await navegador.close();
  c.terminar();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
