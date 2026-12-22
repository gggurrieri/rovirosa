// Constancia de entrega con firma: link del chofer (sin usuario), firma en el celular, PDF,
// mandar al cliente, anular el link y entregar desde la app.
const c = require("./comun.cjs");

const V12 = c.sql("select id from public.viajes where empresa_id = '00000000-0000-4000-8000-000000000001' and numero = 12");
// Los autos del viaje #12 no tienen patente ni chasis en la base de prueba: sin eso no se entregan
// (entrega 1b, se prueba en 58-identificacion). Acá se les carga un chasis.
c.sql(`update public.vehiculos set vin = upper(left(md5(id::text), 17)) where dominio is null and vin is null
  and id in (select vehiculo_id from public.items_viaje where viaje_id = '${V12}')`);
// Esta prueba es de la firma y la constancia: las fotos (obligatorias por defecto) se prueban en 34-fotos.
c.sql("update public.empresas set fotos_obligatorias = false where id = '00000000-0000-4000-8000-000000000001'");

/** Firma con el dedo (o el mouse) en el recuadro: unos trazos en zigzag. */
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

  // 1. Administración (computadora) arma el link del chofer desde el viaje
  const pc = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(pc, "dueno@demo.com");
  await pc.goto(`${c.APP}/viajes/${V12}`);
  const seccion = pc.locator("section[aria-label='Entregas con firma']");
  c.ok((await seccion.innerText()).includes("Todavía no hay constancias"), "El viaje muestra \"Entregas con firma\", todavía sin constancias");
  await seccion.locator("button:has-text('Link del chofer')").click();
  const wa = seccion.locator("a:has-text('Mandar por WhatsApp')");
  await wa.waitFor();
  const textoWa = decodeURIComponent(new URL(await wa.getAttribute("href")).searchParams.get("text") ?? "");
  const link = (/https?:\/\/\S+\/entrega\/[0-9a-f]{64}/.exec(textoWa) ?? [])[0];
  c.ok(!!link && textoWa.includes("viaje V-0012"), `El link del chofer sale listo para WhatsApp, con el viaje (${link?.slice(-12)})`);

  // 2. El chofer abre el link en su celular, sin usuario: autos y lugares, sin precios
  const chofer = await c.nuevaPagina(navegador);
  await chofer.goto(link);
  const tChofer = await chofer.locator("main").innerText();
  c.ok(tChofer.includes("Viaje V-0012") && (await chofer.locator("section[aria-label^='Entrega a']").count()) === 2, "El chofer ve el viaje V-0012 con sus 2 clientes, sin iniciar sesión");
  c.ok(!/\$|precio|saldo|cobr/i.test(tChofer), "El chofer no ve precios, saldos ni cobros");
  c.ok(await c.sinScrollHorizontal(chofer), "Link del chofer sin scroll horizontal a 375 px");
  const enorme = await chofer.request.post(link, { data: "x".repeat(600_000), headers: { "content-type": "text/plain" } });
  c.ok(enorme.status() === 413, `El link del chofer rechaza envíos enormes antes de procesarlos (${enorme.status()})`);

  // 3. Entrega al primer cliente: sin firma no se guarda; con nombre, DNI y firma, sí
  const grupo = chofer.locator("section[aria-label^='Entrega a']").first();
  const cliente1 = (await grupo.locator("h2").innerText()).trim();
  const inicio = Date.now();
  await grupo.locator("button:has-text('Entregar con firma')").click();
  await grupo.locator("input[autocapitalize=words]").fill("Juan Pérez");
  await grupo.locator("input[inputmode=numeric]").fill("30.123.456");
  await c.deslizar(chofer, "Guardar entrega", grupo);
  c.ok((await grupo.locator("[role=alert]").innerText()).includes("Falta la firma"), "Sin firma: avisa y no guarda");
  await firmar(chofer, grupo);
  await chofer.screenshot({ path: `${c.CAPTURAS}/constancia-1-firma.png`, fullPage: true });
  await c.deslizar(chofer, "Guardar entrega", grupo);
  const hecho = chofer.locator("[role=status]:has-text('Constancia N°')");
  await hecho.waitFor();
  const segundos = Math.round((Date.now() - inicio) / 1000);
  c.ok(true, `El chofer entrega con nombre, DNI y firma (${segundos} s de prueba automática)`);
  const pdfHref = await hecho.locator("a:has-text('Ver la constancia')").getAttribute("href");
  c.ok(c.sql(`select count(*) from public.items_viaje where viaje_id = '${V12}' and fecha_entrega is not null`) === "1", "El auto queda entregado (desde hoy cuenta la cobranza)");
  c.ok(c.sql(`select receptor_dni from public.constancias where viaje_id = '${V12}'`) === "30123456", "Se guarda el DNI limpio, sin foto del documento");
  await chofer.screenshot({ path: `${c.CAPTURAS}/constancia-2-hecha.png` });

  // 4. El PDF de la constancia (lo que se le manda al cliente)
  const pdf = await chofer.request.get(`${c.APP}${pdfHref}`);
  const cuerpo = await pdf.body();
  require("node:fs").writeFileSync(`${c.CAPTURAS}/constancia.pdf`, cuerpo);
  c.ok(pdf.status() === 200 && pdf.headers()["content-type"] === "application/pdf" && cuerpo.subarray(0, 5).toString() === "%PDF-", "La constancia se descarga en PDF");
  const falso = await chofer.request.get(`${c.APP}/constancia/${"0".repeat(64)}`);
  c.ok(falso.status() === 404, "Un link de constancia inventado no abre nada");

  // 5. En el viaje aparece la constancia, lista para mandar al cliente
  await pc.reload();
  const tSeccion = await seccion.innerText();
  c.ok(tSeccion.includes("N° ") && tSeccion.includes("Juan Pérez (DNI 30.123.456)") && tSeccion.includes(cliente1), "El viaje lista la constancia con quién recibió y su DNI");
  // Entrega 2: «Mandar por WhatsApp» de la constancia (se prueba completo en 60-constancia-cliente)
  const alCliente = decodeURIComponent(await seccion.locator("a[data-mandar=whatsapp]").first().getAttribute("href"));
  c.ok(alCliente.includes("constancia de entrega") && alCliente.includes("/constancia/"), "\"Mandar por WhatsApp\" abre WhatsApp con el link de la constancia");

  // 6. Anular el link (por ejemplo, cambió el chofer): deja de servir
  c.ok((await seccion.locator("button:visible:has-text('Anular link')").count()) === 0, "Anular el link no queda a un toque: va en el menú ⋯");
  const menuLink = seccion.locator("summary[aria-label='Más opciones del link del chofer']");
  await menuLink.click();
  await seccion.locator("button:has-text('Anular link del chofer…')").click();
  await seccion.locator("form:has-text('¿Anular el link del chofer?') button:has-text('No')").click();
  c.ok((await seccion.locator("text=¿Anular el link del chofer?").count()) === 0 && c.sql(`select count(*) from public.links_entrega where viaje_id = '${V12}' and revocado_en is null`) !== "0",
    "«No» cierra la confirmación sin anular el link");
  await menuLink.click();
  await seccion.locator("button:has-text('Anular link del chofer…')").click();
  await seccion.locator("form:has-text('¿Anular el link del chofer?') button[type=submit]").click();
  await pc.waitForSelector("[role=status]:has-text('Link anulado')");
  await chofer.goto(link);
  c.ok((await chofer.locator("main").innerText()).includes("Este link del viaje no sirve"), "Con el link anulado, el chofer ve que no sirve y a quién pedirle otro");

  // 7. Rodrigo entrega el otro auto desde la app (como con la Amarok): el viaje queda entregado
  const cel = await c.nuevaPagina(navegador);
  await c.entrar(cel, "dueno@demo.com");
  await cel.goto(`${c.APP}/viajes/${V12}`);
  await Promise.all([cel.waitForURL(/entregar$/), cel.click("section[aria-label='Acción principal'] a:has-text('Entregar con firma')")]);
  // Queda un solo cliente sin entregar: el formulario ya viene abierto (un toque menos)
  const pendiente = cel.locator("section[aria-label^='Entrega a']:has(canvas)");
  c.ok((await pendiente.count()) === 1 && (await cel.locator("section[aria-label^='Entrega a'] button:has-text('Entregar con firma')").count()) === 0,
    "Desde la app, con un solo cliente pendiente, la firma ya está abierta");
  await pendiente.locator("input").nth(1).fill("Ana Gómez");
  await pendiente.locator("input[inputmode=numeric]").fill("27888999");
  await firmar(cel, pendiente);
  await c.deslizar(cel, "Guardar entrega", pendiente);
  await cel.waitForSelector("text=Todos los autos de este viaje están entregados");
  c.ok(c.sql(`select estado from public.viajes where id = '${V12}'`) === "entregado", "Con todos los autos entregados, el viaje pasa solo a \"Entregado\"");
  c.ok(c.sql(`select count(*) from public.constancias where viaje_id = '${V12}' and registrado_por is not null`) === "1", "La entrega desde la app queda a nombre de quien la hizo");
  c.ok(await c.sinScrollHorizontal(cel), "Entregar con firma sin scroll horizontal a 375 px");

  // 8. Una constancia mal cargada se anula con motivo: el auto vuelve a quedar sin entregar
  await pc.goto(`${c.APP}/viajes/${V12}`);
  c.ok((await seccion.locator("button:visible:has-text('Anular constancia')").count()) === 0, "Anular una constancia no queda a un toque: va en el menú ⋯");
  await seccion.locator("summary[aria-label^='Más opciones de la constancia']").last().click();
  await seccion.locator("button:has-text('Anular constancia…')").last().click();
  const confirmar = seccion.locator("form:has-text('¿Anular la constancia')");
  await confirmar.locator("input[name=motivo]").fill("Firmó otra persona por error");
  await confirmar.locator("button[type=submit]").click();
  await pc.waitForFunction(() => document.body.innerText.includes("Anulada: Firmó otra persona por error"));
  c.ok(c.sql(`select estado from public.viajes where id = '${V12}'`) === "en_viaje", "Anular una constancia libera el auto y el viaje vuelve a \"En viaje\"");

  for (const p of [pc, chofer, cel]) c.ok(p.errores.length === 0, `Sin errores de JavaScript ${p.errores.join(" ")}`);
  await navegador.close();
  c.terminar();
})();
