// Sistema de diseño: el catálogo carga, todo lo que se toca mide 44 px o más y no hay scroll horizontal.
const c = require("./comun.cjs");

/** Elementos tocables de <main> con menos de 44 px de alto (o de ancho, salvo los links de texto). */
const chicos = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("main a, main button, main input:not([type=hidden]):not(.sr-only), main select, main textarea, main label:has(input.sr-only)")]
      .filter((e) => e.offsetParent !== null)
      .map((e) => ({ e, r: e.getBoundingClientRect() }))
      .filter(({ r }) => r.height < 44)
      .map(({ e, r }) => `${e.tagName.toLowerCase()} "${(e.textContent || e.getAttribute("aria-label") || "").trim().slice(0, 30)}" ${Math.round(r.height)}px`),
  );

(async () => {
  const navegador = await c.abrirNavegador();
  for (const ancho of [375, 1280]) {
    const page = await c.nuevaPagina(navegador, { ancho });
    await c.entrar(page, "dueno@demo.com");
    await page.goto(`${c.APP}/diseno`);
    // (el catálogo muestra un esqueleto de carga a propósito: no se espera a que "termine")
    await page.waitForSelector("text=Barra de acciones");
    const t = await page.locator("main").innerText();
    c.ok(t.includes("Sistema de diseño") && t.includes("Botones") && t.includes("Campos"), `El catálogo carga a ${ancho} px`);
    const problemas = await chicos(page);
    c.ok(problemas.length === 0, `Todo lo tocable del catálogo mide 44 px o más a ${ancho} px ${problemas.join(", ")}`);
    c.ok(await c.sinScrollHorizontal(page), `Catálogo sin scroll horizontal a ${ancho} px`);
    // El error de un campo queda asociado al campo (lectores de pantalla)
    const dni = page.locator("input[inputmode=numeric]");
    c.ok((await dni.getAttribute("aria-invalid")) === "true" && !!(await dni.getAttribute("aria-describedby")), "El campo con error lo anuncia (aria-invalid y aria-describedby)");
    await page.screenshot({ path: `${c.CAPTURAS}/diseno-${ancho}.png`, fullPage: true });
    c.ok(page.errores.length === 0, `Sin errores de JavaScript ${page.errores.join(" ")}`);
    await page.context().close();
  }
  // Inicio de una empresa recién creada (sin viajes, clientes ni cobros): los vacíos con su link
  // a "Cargá un viaje" también se tocan cómodos. Antes fallaba solo en la CI, según los datos.
  const vacia = await c.nuevaPagina(navegador);
  await c.entrar(vacia, "otra@demo.com");
  for (const ruta of ["/", "/clientes", "/viajes", "/cobros"]) {
    await vacia.goto(`${c.APP}${ruta}`);
    await c.texto(vacia);
    const problemas = await chicos(vacia);
    if (ruta === "/") await vacia.screenshot({ path: `${c.CAPTURAS}/inicio-vacio-375.png`, fullPage: true });
    c.ok(problemas.length === 0, `Empresa vacía ${ruta}: todo lo tocable mide 44 px o más a 375 px ${problemas.join(", ")}`);
  }
  c.ok(vacia.errores.length === 0, `Sin errores de JavaScript ${vacia.errores.join(" ")}`);
  await vacia.context().close();

  // Con un viaje que sale hoy, además de los de la demo: Inicio con todos los bloques llenos
  c.sql(`set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
    select public.crear_viaje(gen_random_uuid(), '${c.hoyAR}', null, 'Buenos Aires', 'Pinamar', null, 'ARS',
      (select id from public.unidades where nombre = 'Camioneta'), null, null,
      jsonb_build_array(jsonb_build_object('cliente_id', (select id from public.clientes where nombre like 'Juan Pérez%'),
        'vehiculo', jsonb_build_object('marca', 'Fiat', 'modelo', '600', 'chasis', upper(left(md5(random()::text), 17))), 'precio_centavos', 100000)))`);

  // Pantallas de Rodrigo en el celular: nada tocable de menos de 44 px
  const V12 = c.sql("select id from public.viajes where empresa_id = '00000000-0000-4000-8000-000000000001' and numero = 12");
  const cel = await c.nuevaPagina(navegador);
  await c.entrar(cel, "dueno@demo.com");
  for (const ruta of ["/", `/viajes/${V12}`, `/viajes/${V12}/entregar`, "/cobros", "/mas", "/clientes", "/clientes/nuevo"]) {
    await cel.goto(`${c.APP}${ruta}`);
    await c.texto(cel);
    const problemas = await chicos(cel);
    if (ruta === "/mas") await cel.screenshot({ path: `${c.CAPTURAS}/mas-celular.png`, fullPage: true });
    c.ok(problemas.length === 0, `${ruta}: todo lo tocable mide 44 px o más a 375 px ${problemas.join(", ")}`);
  }
  c.ok(cel.errores.length === 0, `Sin errores de JavaScript ${cel.errores.join(" ")}`);

  // Oficina (1280 px): Viaje nuevo en dos columnas con "Guardar" a la vista; Configuración agrupada
  const pc = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(pc, "dueno@demo.com");
  await pc.goto(`${c.APP}/viajes/nuevo`);
  await pc.waitForSelector("text=Autos");
  const ruta = await pc.locator("h2:text('Ruta')").boundingBox();
  const autos = await pc.locator("h2:text('Autos')").boundingBox();
  c.ok(autos.x > ruta.x + 300 && Math.abs(autos.y - ruta.y) < 20, "Viaje nuevo a 1280 px: datos del viaje a la izquierda y autos a la derecha");
  const guardar = await pc.locator("button:has-text('Guardar viaje')").boundingBox();
  c.ok(guardar.y + guardar.height <= 900, `"Guardar viaje" se ve sin bajar (${Math.round(guardar.y)} px)`);
  await pc.screenshot({ path: `${c.CAPTURAS}/oficina-viaje-nuevo.png` });
  await pc.goto(`${c.APP}/configuracion`);
  await c.texto(pc);
  await pc.screenshot({ path: `${c.CAPTURAS}/oficina-configuracion.png` });
  c.ok(pc.errores.length === 0, `Sin errores de JavaScript ${pc.errores.join(" ")}`);
  await navegador.close();
  c.terminar();
})();
