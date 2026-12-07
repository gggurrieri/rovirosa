// Constancia completa: el chofer saca fotos guiadas al retirar y al entregar cada auto (con
// ubicación), sin señal las fotos quedan en el celular y se mandan solas, el PDF del cliente suma
// las fotos, y la oficina compara retiro y entrega lado a lado en el viaje (a 375 y a 1280 px).
const c = require("./comun.cjs");
const { PDFDocument } = require("pdf-lib");

const EMPRESA = "00000000-0000-4000-8000-000000000001";
const cliente = (n) => c.sql(`select id from public.clientes where empresa_id = '${EMPRESA}' order by nombre offset ${n} limit 1`);
const [C1, C2] = [cliente(0), cliente(1)];
const V = c.sql(`insert into public.viajes (empresa_id, fecha_salida, fecha_llegada_estimada, origen, destino, estado, notas)
  values ('${EMPRESA}', '${c.dias(0)}', '${c.dias(2)}', 'José C. Paz', 'Córdoba', 'programado', 'Prueba fotos') returning id`).split("\n")[0];
const auto = (cli, marca, modelo, dominio) => {
  const ve = c.sql(`insert into public.vehiculos (empresa_id, cliente_id, marca, modelo, anio, dominio) values ('${EMPRESA}', '${cli}', '${marca}', '${modelo}', 2024, '${dominio}') returning id`).split("\n")[0];
  return c.sql(`insert into public.items_viaje (empresa_id, viaje_id, cliente_id, vehiculo_id, precio_centavos) values ('${EMPRESA}', '${V}', '${cli}', '${ve}', 50000000) returning id`).split("\n")[0];
};
const I1 = auto(C1, "Porsche", "911 GT3", "AF100AA");
const I2 = auto(C2, "Ferrari", "296 GTB", "AF200BB");
const TOKEN = "fa".repeat(32);
c.sql(`insert into public.links_entrega (empresa_id, viaje_id, token, vence) values ('${EMPRESA}', '${V}', '${TOKEN}', '${c.dias(3)}')`);
const fotos = (where) => c.sql(`select count(*) from public.fotos_auto where viaje_id = '${V}' and ${where}`);


// Ubicación fija del celular para los pasos 4 y 5: el navegador guarda la última posición
// (maximumAge) y quitar el permiso no siempre se respeta igual en todas las versiones de Chromium.
async function fijarUbicacion(p, pos) {
  await p.evaluate((pos) => {
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: (ok, error) =>
          pos ? ok({ coords: { latitude: pos.lat, longitude: pos.lng, accuracy: pos.precision } }) : error({ code: 1, message: "Sin permiso" }),
      },
    });
  }, pos);
}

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

  // Una "foto" de verdad (JPEG grande, como la de un celular): la app la tiene que achicar
  const hoja = await c.nuevaPagina(navegador, { ancho: 1280 });
  await hoja.setContent("<body style='margin:0;background:linear-gradient(45deg,#c00,#08f);height:1400px'><h1 style='font:120px sans-serif;color:#fff;padding:80px'>Auto</h1></body>");
  const jpeg = await hoja.screenshot({ type: "jpeg", quality: 95, fullPage: true });
  await hoja.close();
  const foto = (nombre) => ({ name: `${nombre}.jpg`, mimeType: "image/jpeg", buffer: jpeg });

  // Encabezados: el link del chofer puede pedir la ubicación; el resto de la app, no
  const h = (await fetch(`${c.APP}/entrega/${TOKEN}`)).headers.get("permissions-policy") ?? "";
  const hLogin = (await fetch(`${c.APP}/login`)).headers.get("permissions-policy") ?? "";
  c.ok(h.includes("geolocation=(self)") && hLogin.includes("geolocation=()"), "Solo el link del chofer permite pedir la ubicación");

  // 1. El chofer abre su link con el celular y da permiso de ubicación
  const cel = await c.nuevaPagina(navegador);
  await cel.context().grantPermissions(["geolocation"], { origin: c.APP });
  await cel.context().setGeolocation({ latitude: -34.512345, longitude: -58.776543, accuracy: 15 });
  await cel.goto(`${c.APP}/entrega/${TOKEN}`);
  const retiro = cel.locator("section[aria-label='Retiro de autos']");
  await retiro.waitFor();
  c.ok(!(await cel.content()).includes("clave-servicio-prueba"), "La clave de servicio nunca llega al navegador");
  await retiro.locator("button[aria-label^='Retirar Porsche']").click();
  c.ok((await retiro.innerText()).includes("Faltan las fotos de frente, trasera y tablero"), "Sin fotos dice qué falta y no deja confirmar");
  c.ok(await retiro.locator("button[aria-label$='para confirmar']").first().isDisabled(), "El deslizable de Confirmar retiro está bloqueado");

  // 2. Secuencia guiada: frente, (saltea lateral), trasera, (saltea lateral), tablero y un daño
  const subir = async (zona, angulo, nombre) => {
    await zona.locator(`input[aria-label='Sacar foto: ${angulo} de ${nombre}']`).setInputFiles(foto(angulo));
  };
  const nombre1 = "Porsche 911 GT3 2024";
  await retiro.locator("button:has-text('Sacar foto: Frente')").waitFor();
  await subir(retiro, "Frente", nombre1);
  await retiro.locator("button:has-text('Saltear')").click(); // lateral izquierdo
  await subir(retiro, "Trasera", nombre1);
  await retiro.locator("button:has-text('Saltear')").click(); // lateral derecho
  await subir(retiro, "Tablero", nombre1);
  await retiro.locator("button:has-text('+ Foto de un daño')").click();
  await retiro.getByLabel("¿Qué daño es y dónde?").fill("Raspón en el paragolpes delantero");
  await subir(retiro, "Daño", nombre1);
  await retiro.locator("text=✓ Fotos de la vuelta listas").waitFor();
  await cel.waitForFunction(() => !document.body.innerText.includes("se están mandando") && !document.body.innerText.includes("se está mandando"), null, { timeout: 20000 });
  c.ok(fotos(`item_id = '${I1}' and momento = 'retiro' and subida_en is not null`) === "4", "Las 4 fotos del retiro llegaron (frente, trasera, tablero y daño)");
  c.ok(c.sql(`select max(bytes) < 1000000 and min(bytes) > 2000 from public.fotos_auto where viaje_id = '${V}'`) === "t", `Llegan achicadas (la original pesa ${Math.round(jpeg.length / 1024)} KB)`);
  c.ok(c.sql(`select bool_and(ruta like '${EMPRESA}/${V}/${I1}/%.jpg') from public.fotos_auto where item_id = '${I1}'`) === "t", "Cada foto queda en la carpeta de la empresa, el viaje y el auto");
  await cel.screenshot({ path: `${c.CAPTURAS}/fotos-1-retiro.png`, fullPage: true });

  // 3. Confirmar el retiro: guarda hora y ubicación; el viaje pasa a "en retiro"
  await c.deslizar(cel, "Confirmar retiro", retiro);
  await retiro.locator("[role=status]:has-text('retirado a las')").waitFor();
  c.ok((await retiro.innerText()).includes("con ubicación"), "Confirma el retiro con ubicación");
  c.ok(c.sql(`select lat = -34.51235 and lng = -58.77654 and precision_m = 15 from public.registros_auto where item_id = '${I1}' and momento = 'retiro'`) === "t", "La ubicación se guarda redondeada a ~1 m con su precisión");
  c.ok(c.sql(`select estado from public.viajes where id = '${V}'`) === "en_retiro", "El primer retiro pone el viaje \"en retiro\"");
  c.ok(fotos(`item_id = '${I1}' and registro_id is not null`) === "4", "Las fotos quedan atadas al retiro");

  // 4. Sin señal: la foto queda en el celular y se manda sola al volver; sin permiso de ubicación, se retira igual
  await fijarUbicacion(cel, null); // sin permiso de ubicación
  await retiro.locator("button[aria-label^='Retirar Ferrari']").click();
  const nombre2 = "Ferrari 296 GTB 2024";
  await cel.context().setOffline(true);
  await subir(retiro, "Frente", nombre2);
  await retiro.locator("text=Sin señal: se manda sola").waitFor({ timeout: 20000 });
  c.ok(fotos(`item_id = '${I2}'`) === "0", "Sin señal la foto no llegó todavía, y la pantalla lo dice");
  await cel.screenshot({ path: `${c.CAPTURAS}/fotos-2-sin-senal.png`, fullPage: true });
  await cel.context().setOffline(false);
  await cel.evaluate(() => window.dispatchEvent(new Event("online")));
  await cel.waitForFunction(() => !document.body.innerText.includes("Sin señal: se manda sola"), null, { timeout: 30000 });
  // El aviso se va apenas arranca el reenvío: esperar a que la base tenga la foto confirmada (hasta 30 s)
  for (let i = 0; i < 60 && fotos(`item_id = '${I2}' and subida_en is not null`) === "0"; i++) await cel.waitForTimeout(500);
  await cel.waitForTimeout(1000); // margen por si llegara una copia
  c.ok(fotos(`item_id = '${I2}' and subida_en is not null`) === "1" && fotos(`item_id = '${I2}'`) === "1", "Al volver la señal, la foto se manda sola (sin duplicarse)");
  await retiro.locator("button:has-text('Saltear')").click();
  await subir(retiro, "Trasera", nombre2);
  await retiro.locator("button:has-text('Saltear')").click();
  await subir(retiro, "Tablero", nombre2);
  await retiro.locator("text=✓ Fotos de la vuelta listas").waitFor();
  await cel.waitForFunction(() => !document.body.innerText.includes("se están mandando") && !document.body.innerText.includes("se está mandando"), null, { timeout: 20000 });
  await c.deslizar(cel, "Confirmar retiro", retiro);
  await retiro.locator("[role=status]:has-text('Ferrari')").waitFor({ timeout: 20000 });
  c.ok((await retiro.innerText()).includes("sin ubicación") && c.sql(`select lat is null from public.registros_auto where item_id = '${I2}' and momento = 'retiro'`) === "t",
    "Sin permiso de ubicación, el retiro se guarda igual (sin ubicación)");

  // 5. Entregar con firma: primero las fotos de la entrega, después nombre, DNI y firma
  await fijarUbicacion(cel, { lat: -31.420083, lng: -64.188776, precision: 900 });
  const grupo = cel.locator("section[aria-label^='Entrega a']").first();
  await grupo.locator("button:has-text('Entregar con firma')").click();
  const nombreGrupo = (await grupo.locator("h2").innerText()).trim();
  const itemGrupo = c.sql(`select id from public.items_viaje where viaje_id = '${V}' and cliente_id = (select id from public.clientes where nombre = '${nombreGrupo.replace(/'/g, "''")}' and empresa_id = '${EMPRESA}')`);
  const nombreAuto = itemGrupo === I1 ? nombre1 : nombre2;
  await grupo.locator("input[autocapitalize=words]").fill("Juan Pérez");
  await grupo.locator("input[inputmode=numeric]").fill("30.123.456");
  await firmar(cel, grupo);
  c.ok((await grupo.innerText()).includes("Faltan las fotos de frente, trasera y tablero"), "Sin las fotos de la entrega no deja guardar");
  await subir(grupo, "Frente", nombreAuto);
  await grupo.locator("button:has-text('Saltear')").click();
  await subir(grupo, "Trasera", nombreAuto);
  await grupo.locator("button:has-text('Saltear')").click();
  await subir(grupo, "Tablero", nombreAuto);
  await grupo.locator("text=✓ Fotos de la vuelta listas").waitFor();
  await cel.waitForFunction(() => !document.body.innerText.includes("se están mandando") && !document.body.innerText.includes("se está mandando"), null, { timeout: 20000 });
  await cel.screenshot({ path: `${c.CAPTURAS}/fotos-3-entrega.png`, fullPage: true });
  await c.deslizar(cel, "Guardar entrega", grupo);
  const hecho = cel.locator("[role=status]:has-text('Constancia N°')");
  await hecho.waitFor({ timeout: 20000 });
  c.ok(c.sql(`select count(*) from public.registros_auto r join public.constancias co on co.id = r.constancia_id where r.item_id = '${itemGrupo}' and r.momento = 'entrega' and r.precision_m = 900`) === "1",
    "La entrega queda con su constancia, la ubicación y la precisión");
  c.ok(fotos(`item_id = '${itemGrupo}' and momento = 'entrega' and registro_id is not null`) === "3", "Las 3 fotos de la entrega quedan atadas a la entrega");
  c.ok(await c.sinScrollHorizontal(cel), "Sin scroll horizontal a 375 px en el link del chofer");
  c.ok(cel.errores.length === 0, `Sin errores de JavaScript en el link (${cel.errores.join(" | ")})`);

  // 6. El PDF del cliente suma una página con las fotos (y nunca la ubicación)
  const tokenConstancia = c.sql(`select co.token from public.constancias co join public.registros_auto r on r.constancia_id = co.id where r.item_id = '${itemGrupo}'`);
  const pdf = await fetch(`${c.APP}/constancia/${tokenConstancia}`);
  const bytes = new Uint8Array(await pdf.arrayBuffer());
  const doc = await PDFDocument.load(bytes);
  c.ok(pdf.status === 200 && doc.getPageCount() >= 2, `El PDF de la constancia suma las fotos (${doc.getPageCount()} páginas, ${Math.round(bytes.length / 1024)} KB)`);
  c.ok(bytes.length < 6_000_000, "El PDF pesa menos de 6 MB (lo que acepta Netlify)");

  // 7. La oficina compara retiro y entrega en el viaje (computadora y celular)
  for (const ancho of [1280, 375]) {
    const p = await c.nuevaPagina(navegador, { ancho });
    await c.entrar(p, "dueno@demo.com");
    await p.goto(`${c.APP}/viajes/${V}`);
    const sec = p.locator("section[aria-label='Fotos de retiro y entrega']");
    await sec.waitFor();
    const img = sec.locator(`img[alt='Frente · entrega']`).first();
    await img.scrollIntoViewIfNeeded();
    await p.waitForFunction((el) => el.complete && el.naturalWidth > 0, await img.elementHandle(), { timeout: 15000 });
    const t = await sec.innerText();
    c.ok(t.includes("Retiro") && t.includes("Entrega") && t.includes("Raspón en el paragolpes delantero"), `Se ven retiro, entrega y el daño anotado (${ancho} px)`);
    const mapa = sec.locator("a[href^='https://www.google.com/maps/search/?api=1&query=-34.51235,-58.77654']");
    c.ok((await mapa.count()) === 1 && t.includes("Ubicación aproximada (± 900 m)") && t.includes("Sin ubicación"), `Ubicación con link al mapa, aproximada y sin ubicación (${ancho} px)`);
    c.ok(await c.sinScrollHorizontal(p), `Sin scroll horizontal a ${ancho} px`);
    await p.screenshot({ path: `${c.CAPTURAS}/fotos-4-oficina-${ancho}.png`, fullPage: true });
    await p.close();
  }

  // 8. El dueño puede apagar las fotos obligatorias
  const conf = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(conf, "dueno@demo.com");
  await conf.goto(`${c.APP}/configuracion/empresa`);
  const casilla = conf.getByLabel(/Pedir fotos al retirar y al entregar/);
  c.ok(await casilla.isChecked(), "Las fotos vienen obligatorias");
  await casilla.uncheck();
  await conf.waitForFunction(() => true);
  for (let i = 0; i < 20 && c.sql(`select fotos_obligatorias from public.empresas where id = '${EMPRESA}'`) !== "f"; i++) await conf.waitForTimeout(250);
  c.ok(c.sql(`select fotos_obligatorias from public.empresas where id = '${EMPRESA}'`) === "f", "El dueño apaga las fotos obligatorias desde Configuración");

  await navegador.close();
  c.terminar();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
