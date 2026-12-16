// Recibo de pago: al registrar un pago en efectivo, un toque lo manda por WhatsApp con el link del
// PDF (sin login); el número es correlativo por empresa y no cambia si se manda de nuevo; sin
// WhatsApp cargado se baja el PDF; anulado el pago, el link sigue y la base lo marca anulado.
const c = require("./comun.cjs");

const EMPRESA = "00000000-0000-4000-8000-000000000001";
c.sql(`update public.clientes set whatsapp = null where nombre = 'María Gómez (ficticia)'`);

async function capturarWhatsApp(page) {
  const abiertos = [];
  await page.context().route("https://wa.me/**", (ruta) => {
    abiertos.push(ruta.request().url());
    return ruta.fulfill({ status: 200, contentType: "text/html", body: "<p>WhatsApp</p>" });
  });
  return abiertos;
}

async function registrarPago(page, cliente, monto) {
  await page.goto(`${c.APP}/cobros/nuevo`);
  await page.fill("input[type=search]", cliente);
  await page.click(`button:has-text('${cliente}')`);
  await page.fill("#monto", monto);
  await page.click("label:has-text('Efectivo')");
  await page.click("button[type=submit]:has-text('Registrar pago')");
  await page.waitForURL(/cobros\?registrado=/).catch(async (e) => {
    await page.screenshot({ path: `${c.CAPTURAS}/recibo-falla-${cliente}.png`, fullPage: true });
    throw e;
  });
  return new URL(page.url()).searchParams.get("registrado");
}

(async () => {
  const navegador = await c.abrirNavegador();
  const cel = await c.nuevaPagina(navegador, { ancho: 375 });
  const abiertos = await capturarWhatsApp(cel);
  await c.entrar(cel, "dueno@demo.com");

  // 1. Pago en efectivo de Juan Pérez → "Mandar recibo por WhatsApp" con el número 0001 y el link
  const pago1 = await registrarPago(cel, "Juan Pérez", "950.000");
  const confirmacion = cel.locator("button:has-text('Mandar recibo por WhatsApp')").first();
  c.ok(await confirmacion.isVisible(), "Al registrar el pago aparece \"Mandar recibo por WhatsApp\"");
  c.ok(await c.sinScrollHorizontal(cel), "Confirmación con el recibo sin scroll horizontal a 375 px");
  await cel.screenshot({ path: `${c.CAPTURAS}/recibo-1-confirmacion.png`, fullPage: true });
  await Promise.all([cel.waitForURL(/wa\.me/), confirmacion.click()]);
  const wa = decodeURIComponent(abiertos.at(-1) ?? "");
  const link = (wa.match(/https?:\/\/[^\s]+\/recibo\/[0-9a-f]{64}/) ?? [])[0];
  c.ok(wa.startsWith("https://wa.me/5491100000000?text=") && wa.includes("Hola Juan Pérez") && wa.includes("recibo N° 0001 por $ 950.000") && Boolean(link),
    "WhatsApp al número del cliente con el recibo N° 0001 por $ 950.000 y su link");
  c.ok(c.sql(`select numero from public.recibos where pago_id = '${pago1}'`) === "1", "La base guarda el recibo N° 1 de ese pago");

  // 2. El link abre el PDF sin login; un token inventado no
  const anonimo = await navegador.newContext();
  const r = await anonimo.request.get(link);
  c.ok(r.status() === 200 && (r.headers()["content-type"] ?? "").includes("application/pdf") && (await r.body()).subarray(0, 5).toString() === "%PDF-",
    "El link del recibo abre el PDF sin iniciar sesión");
  c.ok((r.headers()["cache-control"] ?? "").includes("no-store") && (r.headers()["x-robots-tag"] ?? "").includes("noindex"), "El PDF no se guarda en caché ni se indexa");
  const inventado = await anonimo.request.get(`${c.APP}/recibo/${"0".repeat(64)}`);
  c.ok(inventado.status() === 404, "Un link inventado da \"no existe\"");
  const sinLogin = await anonimo.request.get(`${c.APP}/cobros/pagos/${pago1}/recibo`, { maxRedirects: 0 });
  c.ok(sinLogin.status() !== 200 || !(sinLogin.headers()["content-type"] ?? "").includes("pdf"), "Sin sesión, la ruta interna del recibo no entrega el PDF");

  // 3. Mandarlo otra vez desde la lista: mismo número, mismo link
  await cel.goto(`${c.APP}/cobros`);
  const tarjeta = cel.locator("li", { hasText: "Juan Pérez (ficticio)" }).filter({ hasText: "$ 950.000" }).first();
  await Promise.all([cel.waitForURL(/wa\.me/), tarjeta.locator("button:has-text('Mandar recibo por WhatsApp')").click()]);
  c.ok(decodeURIComponent(abiertos.at(-1) ?? "").includes(link) && c.sql(`select count(*) from public.recibos where empresa_id = '${EMPRESA}'`) === "1",
    "Mandarlo de nuevo usa el mismo recibo (N° 0001, mismo link)");

  // 4. Cliente sin WhatsApp: avisa y ofrece cargarlo; no se numera nada. El PDF sale igual y es el N° 2
  const pago2 = await registrarPago(cel, "María Gómez", "100.000");
  await cel.locator("button:has-text('Mandar recibo por WhatsApp')").first().click();
  await cel.locator("[role=alert]:has-text('Falta el WhatsApp')").waitFor();
  c.ok((await cel.locator("a:has-text('Cargar el WhatsApp')").count()) === 1 && c.sql(`select count(*) from public.recibos where pago_id = '${pago2}'`) === "0",
    "Sin WhatsApp: avisa, ofrece cargarlo y no numera un recibo que no salió");
  const pdf2 = await cel.request.get(`${c.APP}/cobros/pagos/${pago2}/recibo`);
  c.ok(pdf2.status() === 200 && (pdf2.headers()["content-type"] ?? "").includes("pdf") && c.sql(`select numero from public.recibos where pago_id = '${pago2}'`) === "2",
    "\"Ver recibo\" baja el PDF (N° 0002) para mandarlo por otro lado");

  // 4b. «Ver recibo» abre el recibo dentro de la app (con «Volver»), sin salir a otra app,
  //     y dice lo mismo que el PDF
  await cel.goto(`${c.APP}/cobros`);
  await c.texto(cel);
  const tarjetaMaria = cel.locator("li", { hasText: "María Gómez (ficticia)" }).filter({ hasText: "$ 100.000" }).first();
  // «Ver recibo» va en el menú ⋯ del pago (a la vista queda solo «Mandar recibo»)
  await tarjetaMaria.locator("summary").click();
  await Promise.all([cel.waitForURL(new RegExp(`/cobros/pagos/${pago2}/ver$`)), tarjetaMaria.getByRole("link", { name: "Ver recibo" }).click()]);
  await c.texto(cel);
  const recibo = cel.getByRole("article", { name: "Recibo N° 0002" });
  const enPantalla = (await recibo.innerText()).replace(/\s+/g, " ");
  c.ok(enPantalla.includes("Recibimos de María Gómez la suma de $ 100.000 (pesos cien mil)") && enPantalla.includes("Total recibido $ 100.000")
    && enPantalla.includes("Documento no válido como factura."), `La pantalla muestra el recibo N° 0002 completo (${enPantalla.slice(0, 120)}…)`);
  const pdfDeNuevo = await cel.request.get(`${c.APP}/cobros/pagos/${pago2}/recibo`);
  c.ok((pdfDeNuevo.headers()["content-disposition"] ?? "").includes("recibo-0002.pdf") && c.sql(`select count(*) from public.recibos where pago_id = '${pago2}'`) === "1",
    "Ver el recibo en pantalla y bajar el PDF usan el mismo número (no gasta números)");
  c.ok(await cel.getByRole("link", { name: "Volver a Cobros" }).isVisible(), "Tiene «Volver a Cobros» (en la app instalada no hay botón atrás)");
  c.ok(await cel.getByRole("link", { name: /Compartir o guardar el PDF/ }).isVisible() && await cel.locator("button:has-text('Mandar recibo por WhatsApp')").isVisible(),
    "Desde el recibo: mandarlo por WhatsApp o compartir el PDF");
  c.ok(await c.sinScrollHorizontal(cel), "Recibo en pantalla sin scroll horizontal a 375 px");
  await cel.screenshot({ path: `${c.CAPTURAS}/recibo-3-pantalla-375.png`, fullPage: true });
  const prefetch = c.sql(`select count(*) from public.recibos where empresa_id = '${EMPRESA}'`);
  await cel.goto(`${c.APP}/cobros`);
  await c.texto(cel);
  await cel.waitForTimeout(800);
  c.ok(c.sql(`select count(*) from public.recibos where empresa_id = '${EMPRESA}'`) === prefetch, "Mirar la lista no numera recibos (sin prefetch de «Ver recibo»)");

  // 5. Anulado el pago, el link sigue abriendo (la base lo marca anulado) y la tarjeta ya no ofrece el recibo
  c.sql(`update public.pagos set anulado_en = now(), anulado_motivo = 'Prueba' where id = '${pago1}'`);
  const token = link.split("/").pop();
  c.ok((await anonimo.request.get(link)).status() === 200 && c.sql(`select (public.recibo_publico('${token}') ->> 'anulado')`) === "true",
    "Anulado el pago, el link sigue y el recibo sale ANULADO");
  await cel.goto(`${c.APP}/cobros`);
  const anuladaTarjeta = cel.locator("li", { hasText: "Anulado: Prueba" }).first();
  c.ok((await anuladaTarjeta.locator("button:has-text('Mandar recibo')").count()) === 0, "Un pago anulado no ofrece mandar recibo");

  // 6. En la compu: los botones de cada pago entran sin desbordar
  const pc = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(pc, "dueno@demo.com");
  await pc.goto(`${c.APP}/cobros`);
  await c.texto(pc);
  c.ok(await c.sinScrollHorizontal(pc), "Cobros con los botones del recibo sin scroll horizontal a 1280 px");
  await pc.screenshot({ path: `${c.CAPTURAS}/recibo-2-cobros-pc.png`, fullPage: true });

  await anonimo.close();
  await c.terminar(navegador);
})();
