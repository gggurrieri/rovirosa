// En la app instalada, la constancia se ve en una pantalla con "Volver al viaje" y el PDF se
// comparte (no se abre suelto: en el iPhone no habría forma de volver a la app).
const c = require("./comun.cjs");

const V12 = c.sql("select id from public.viajes where empresa_id = '00000000-0000-4000-8000-000000000001' and numero = 12");
// Los autos del viaje #12 no tienen patente ni chasis en la base de prueba: sin eso no se entregan
// (entrega 1b, se prueba en 58-identificacion). Acá se les carga un chasis.
c.sql(`update public.vehiculos set vin = upper(left(md5(id::text), 17)) where dominio is null and vin is null
  and id in (select vehiculo_id from public.items_viaje where viaje_id = '${V12}')`);

async function firmar(page, grupo) {
  const lienzo = grupo.locator("canvas[aria-label='Recuadro para firmar']");
  await lienzo.scrollIntoViewIfNeeded();
  const r = await lienzo.boundingBox();
  await page.mouse.move(r.x + 20, r.y + r.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(r.x + 20 + i * 20, r.y + r.height / 2 + (i % 2 ? -30 : 30), { steps: 3 });
  await page.mouse.up();
}

(async () => {
  const navegador = await c.abrirNavegador();

  // Celular con la app instalada (pantalla de inicio): sin barra del navegador y con menú de compartir
  const cel = await c.nuevaPagina(navegador);
  await cel.addInitScript(() => {
    Object.defineProperty(navigator, "standalone", { value: true });
    window.__compartido = [];
    navigator.canShare = (d) => !!d?.files?.length;
    navigator.share = async (d) => {
      window.__compartido.push(d.files.map((f) => `${f.name} ${f.type} ${f.size}`).join());
    };
  });
  await c.entrar(cel, "dueno@demo.com");

  // 1. Entregar con firma desde la app
  await cel.goto(`${c.APP}/viajes/${V12}/entregar`);
  const grupo = cel.locator("section[aria-label^='Entrega a']").first();
  await grupo.locator("button:has-text('Entregar con firma')").click();
  await grupo.locator("input").nth(1).fill("Juan Pérez");
  await grupo.locator("input[inputmode=numeric]").fill("30.123.456");
  await firmar(cel, grupo);
  await c.deslizar(cel, "Guardar entrega", grupo);
  const hecho = cel.locator("[role=status]:has-text('Constancia N°')");
  await hecho.waitFor();

  // 2. "Ver la constancia" queda dentro de la app, con forma de volver
  await Promise.all([cel.waitForURL(/\/viajes\/[0-9a-f-]{36}\/constancias\/\d+$/), hecho.locator("a:has-text('Ver la constancia')").click()]);
  const t = await c.texto(cel);
  c.ok(t.includes("Volver al viaje V-0012") && t.includes("Constancia de entrega N°") && t.includes("Juan Pérez · DNI 30.123.456"), "La constancia se ve en una pantalla de la app, con \"Volver al viaje\"");
  c.ok((await cel.locator("img[alt='Firma de Juan Pérez']").evaluate((i) => i.complete && i.naturalWidth > 0)), "Se ve la firma");
  c.ok(!/\$|precio|saldo/i.test(await cel.locator("article").innerText()), "La constancia no muestra precios");
  c.ok(await c.sinScrollHorizontal(cel), "Sin scroll horizontal a 375 px");
  await cel.screenshot({ path: `${c.CAPTURAS}/constancia-en-la-app.png`, fullPage: true });

  // 3. El PDF se comparte con el menú del celular; la app no se va del lugar
  const antes = cel.url();
  await cel.click("a:has-text('Compartir o guardar el PDF')");
  await cel.waitForFunction(() => window.__compartido.length > 0);
  const compartido = await cel.evaluate(() => window.__compartido[0]);
  c.ok(/^constancia-\d+\.pdf application\/pdf \d{3,}/.test(compartido), `Comparte el PDF como archivo (${compartido})`);
  c.ok(cel.url() === antes, "Sigue en la pantalla de la constancia");

  // 4. Volver al viaje, y desde el viaje "Ver constancia" abre la misma pantalla
  await Promise.all([cel.waitForURL(`${c.APP}/viajes/${V12}`), cel.click("a:has-text('Volver al viaje')")]);
  const seccion = cel.locator("section[aria-label='Entregas con firma']");
  await Promise.all([cel.waitForURL(/\/constancias\/\d+$/), seccion.locator("a:has-text('Ver constancia')").first().click()]);
  c.ok((await c.texto(cel)).includes("Volver al viaje"), "Desde el viaje, \"Ver constancia\" abre la pantalla de la app");

  // 5. En la computadora (navegador común) el PDF se abre en otra pestaña
  const pc = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(pc, "dueno@demo.com");
  await pc.goto(cel.url());
  await c.texto(pc);
  const enlace = pc.locator("a:has-text('Compartir o guardar el PDF')");
  c.ok((await enlace.getAttribute("target")) === "_blank" && /^\/constancia\/[0-9a-f]{64}$/.test(await enlace.getAttribute("href")), "En la compu el PDF abre en otra pestaña");

  // 6. Una constancia que no existe no abre nada
  await pc.goto(`${c.APP}/viajes/${V12}/constancias/99999`);
  c.ok((await c.texto(pc)).includes("No encontramos lo que buscabas"), "Un número de constancia que no existe no abre nada");

  c.ok([cel, pc].every((p) => p.errores.length === 0), "Sin errores de JavaScript");
  await navegador.close();
  c.terminar();
})();
