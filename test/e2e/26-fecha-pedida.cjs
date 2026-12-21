// Fecha que pidió el cliente, por auto: cargarla, el aviso fuera de rango, el detalle y la edición.
const c = require("./comun.cjs");

(async () => {
  const navegador = await c.abrirNavegador();
  const page = await c.nuevaPagina(navegador);
  await c.entrar(page, "dueno@demo.com");

  // 1. El campo arranca cerrado: no suma toques a la carga rápida
  await page.goto(`${c.APP}/viajes/nuevo`);
  await c.texto(page);
  c.ok((await page.locator("input[aria-label='Fecha que pidió el cliente, auto 1']").count()) === 0, "La fecha pedida arranca cerrada");

  // 2. Cargar un viaje con la fecha pedida, saliendo después de lo que pidió el cliente
  await page.click("button:has-text('Buenos Aires → Rosario')");
  await page.locator("input[type=date]").first().fill(c.dias(10));
  await page.click("button:has-text('Mosquito 1')");
  await page.fill("input[aria-label='Cliente del auto 1']", "juan");
  await page.click("button:has-text('Juan Pérez')");
  await page.fill("input[aria-label='Marca del auto 1']", "Audi");
  await page.fill("input[aria-label='Modelo del auto 1']", "A4");
  await page.fill("input[aria-label='Patente del auto 1']", "AE261AA");
  await page.click("text=+ Fecha que pidió el cliente (opcional)");
  await page.fill("input[aria-label='Fecha que pidió el cliente, auto 1']", c.dias(5));
  await page.click("[aria-label='Margen de la fecha, auto 1'] >> text=±2 días");
  let t = await c.texto(page);
  c.ok(/Juan Pérez \(ficticio\) lo pidió para el .* \(±2 días\) y el viaje sale después/.test(t), "Avisa que el viaje sale después de lo pedido");
  c.ok(await c.sinScrollHorizontal(page), "Nuevo viaje con la fecha abierta, sin scroll horizontal a 375 px");

  // Dentro del margen, el aviso se va
  await page.locator("input[type=date]").first().fill(c.dias(6));
  t = await c.texto(page);
  c.ok(!t.includes("lo pidió para el"), "Dentro del margen no hay aviso");

  await Promise.all([page.waitForURL(/\/viajes\/[0-9a-f-]{36}\?creado=1/), page.click("button[type=submit]")]);
  const viaje = page.url().match(/viajes\/([0-9a-f-]{36})/)[1];
  const guardado = c.sql(`select fecha_deseada::text || '±' || flexibilidad_dias from items_viaje where viaje_id = '${viaje}'`);
  c.ok(guardado === `${c.dias(5)}±2`, `Se guardó la fecha pedida y el margen (${guardado})`);
  t = await c.texto(page);
  c.ok(/Lo pidió para el \d\d\/\d\d\/\d{4} \(±2 días\)/.test(t), "El detalle del viaje muestra la fecha pedida");

  // 3. Editar: cambiar el margen y sacar la fecha
  await page.goto(`${c.APP}/viajes/${viaje}/editar`);
  await c.texto(page);
  const nombre = await page.locator("[aria-label^='Margen de la fecha']").getAttribute("aria-label");
  await page.click(`[aria-label='${nombre}'] >> text=±7 días`);
  await Promise.all([page.waitForURL(new RegExp(`/viajes/${viaje}(\\?|$)`)), page.click("button[type=submit]")]);
  c.ok(c.sql(`select flexibilidad_dias from items_viaje where viaje_id = '${viaje}'`) === "7", "Editar viaje cambia el margen");
  c.ok(
    c.sql(`select count(*) from auditoria where tabla = 'items_viaje' and despues ->> 'flexibilidad_dias' = '7'`) === "1",
    "El cambio queda en el historial",
  );

  await page.goto(`${c.APP}/viajes/${viaje}/editar`);
  await c.texto(page);
  await page.click("text=Sacar la fecha");
  await Promise.all([page.waitForURL(new RegExp(`/viajes/${viaje}(\\?|$)`)), page.click("button[type=submit]")]);
  c.ok(c.sql(`select coalesce(fecha_deseada::text, '∅') || '±' || flexibilidad_dias from items_viaje where viaje_id = '${viaje}'`) === "∅±0", "Sacar la fecha deja el auto sin fecha ni margen");

  // 4. En la compu, igual
  const pc = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(pc, "dueno@demo.com");
  await pc.goto(`${c.APP}/viajes/nuevo`);
  await c.texto(pc);
  await pc.click("text=+ Fecha que pidió el cliente (opcional)");
  c.ok((await pc.locator("input[aria-label='Fecha que pidió el cliente, auto 1']").count()) === 1 && (await c.sinScrollHorizontal(pc)), "A 1280 px se abre y no hay scroll horizontal");

  c.ok(page.errores.length === 0 && pc.errores.length === 0, `Sin errores de JavaScript ${[...page.errores, ...pc.errores].join(" ")}`);
  await navegador.close();
  c.terminar();
})();
