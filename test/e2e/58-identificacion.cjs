// Patente o N.º de chasis obligatorios (entrega 1b): Nuevo viaje con «Lo completo después», aviso en
// el detalle y en Inicio, filtro «Falta patente o chasis» en Viajes, entrega sin firma bloqueada,
// entrega con firma desde la app bloqueada hasta cargar el chasis (y la constancia sale con él), y el
// link del chofer: retiro con el chasis, carrera con la oficina («Quedó ese»), chasis tapado y entrega.
// En el celular (375 px) y en la computadora (1280 px), sin scroll horizontal. Nunca dice «VIN».
const c = require("./comun.cjs");

const EMPRESA = "00000000-0000-4000-8000-000000000001";
const V12 = c.sql("select id from public.viajes where empresa_id = '00000000-0000-4000-8000-000000000001' and numero = 12");
const item12 = (marca) => c.sql(`select i.id from items_viaje i join vehiculos v on v.id = i.vehiculo_id where i.viaje_id = '${V12}' and v.marca = '${marca}'`);
const PORSCHE = item12("Porsche");
const MUSTANG = item12("Ford");
const vinDe = (item) => c.sql(`select coalesce(v.vin, '') from items_viaje i join vehiculos v on v.id = i.vehiculo_id where i.id = '${item}'`);
// Autos pendientes con la misma regla que la base (autos_sin_identificar)
const pendientes = () =>
  Number(c.sql(`select count(*) from items_viaje i join viajes v on v.id = i.viaje_id left join vehiculos ve on ve.id = i.vehiculo_id
    where v.empresa_id = '${EMPRESA}' and not i.cancelado and i.fecha_entrega is null and v.estado in ('programado','reprogramado','en_retiro','en_viaje')
      and (ve.id is null or (ve.dominio is null and ve.vin is null))`));
// La firma y las fotos se prueban en 21 y 34: acá, las fotos no son obligatorias
c.sql(`update public.empresas set fotos_obligatorias = false where id = '${EMPRESA}'`);
const TOKEN = "1b".repeat(32);
c.sql(`insert into public.links_entrega (empresa_id, viaje_id, token, vence) values ('${EMPRESA}', '${V12}', '${TOKEN}', '${c.dias(3)}')`);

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
  const cel = await c.nuevaPagina(navegador);
  await c.entrar(cel, "dueno@demo.com");

  // 1. Nuevo viaje: sin patente ni chasis no se puede guardar, salvo con «Lo completo después»
  await cel.goto(`${c.APP}/viajes/nuevo`);
  await c.texto(cel);
  await cel.click("button:has-text('Buenos Aires → Rosario')");
  await cel.locator("input[type=date]").first().fill(c.dias(4));
  await cel.click("button:has-text('Mosquito 1')");
  await cel.fill("input[aria-label='Cliente del auto 1']", "juan");
  await cel.click("button:has-text('Juan Pérez')");
  await cel.fill("input[aria-label='Marca del auto 1']", "Audi");
  await cel.fill("input[aria-label='Modelo del auto 1']", "RS6");
  let t = await c.texto(cel);
  c.ok((await cel.locator("input[aria-label='Patente del auto 1']").getAttribute("placeholder")) === "AB 123 CD", "Patente con ejemplo «AB 123 CD» (ya no dice «Opcional»)");
  c.ok(t.includes("Sin patente (0 km): cargá el N.º de chasis."), "Ayuda: «Sin patente (0 km): cargá el N.º de chasis.»");
  c.ok(t.includes("Falta: Auto 1: cargá la patente o el N.º de chasis, o marcá «Lo completo después».") && !(await cel.locator("button[type=submit]").isEnabled()),
    "Sin patente ni chasis: «Guardar viaje» deshabilitado y la barra dice qué falta");
  c.ok(!/\bVIN\b/.test(t) && !t.includes("Opcional") && !t.includes("Si es 0 km, dejala vacía"), "Nuevo viaje no dice VIN, «Opcional» ni «Si es 0 km, dejala vacía»");
  await cel.getByLabel("Lo completo después").check();
  t = await c.texto(cel);
  c.ok(t.includes("1 sin patente ni chasis") && (await cel.locator("button[type=submit]").isEnabled()), "Con «Lo completo después» se puede guardar y la barra lo cuenta");
  c.ok(await c.sinScrollHorizontal(cel), "Nuevo viaje con «Lo completo después», sin scroll horizontal a 375 px");
  await cel.screenshot({ path: `${c.CAPTURAS}/identificacion-1-nuevo-viaje.png`, fullPage: true });
  // Escribir algo hace desaparecer el checkbox (y vuelve sin marcar al borrar)
  await cel.fill("input[aria-label='Patente del auto 1']", "AB1");
  c.ok((await cel.getByLabel("Lo completo después").count()) === 0, "Al escribir, «Lo completo después» desaparece");
  await cel.fill("input[aria-label='Patente del auto 1']", "");
  c.ok(!(await cel.getByLabel("Lo completo después").isChecked()), "Al borrar, vuelve sin marcar");
  await cel.getByLabel("Lo completo después").check();
  await Promise.all([cel.waitForURL(/\/viajes\/[0-9a-f-]{36}\?creado=1/), cel.click("button[type=submit]")]);
  const viaje = cel.url().match(/viajes\/([0-9a-f-]{36})/)[1];
  t = await c.texto(cel);
  c.ok(t.includes("1 auto quedó sin patente ni chasis: cargalo antes de entregarlo."), "Al guardar avisa que quedó un auto sin patente ni chasis");
  c.ok(t.includes("⚠️ 1 sin patente ni chasis") && t.includes("Falta patente o chasis"), "El detalle marca el auto: «⚠️ 1 sin patente ni chasis» y «Falta patente o chasis»");
  c.ok((await cel.locator("button[aria-label='Cargar patente o chasis de Audi RS6']").count()) >= 1, "Con el botón «Cargar ahora»");
  c.ok(await c.sinScrollHorizontal(cel), "Detalle con el aviso, sin scroll horizontal a 375 px");
  await cel.screenshot({ path: `${c.CAPTURAS}/identificacion-2-detalle.png`, fullPage: true });
  c.ok(c.sql(`select count(*) from auditoria where tabla = 'items_viaje' and despues::text like '%identificar%'`) === "0", "«Lo completo después» no se guarda en ningún lado");

  // 2. Inicio: una fila que lleva a Viajes filtrado
  const total = pendientes();
  await cel.goto(`${c.APP}/`);
  const aviso = cel.locator("section[aria-label='Autos sin patente ni chasis']");
  await aviso.waitFor();
  t = await aviso.innerText();
  c.ok(t.includes("Patente o chasis") && t.includes(`${total} autos sin patente ni chasis`) && t.includes("Sin eso no se puede entregar.") && t.includes("Ver cuáles →"),
    `Inicio: «${total} autos sin patente ni chasis» con «Ver cuáles →»`);
  c.ok(!(await c.texto(cel)).includes("Todo al día"), "Con autos pendientes, Inicio no dice «Todo al día»");
  c.ok(await c.sinScrollHorizontal(cel), "Inicio con el aviso, sin scroll horizontal a 375 px");
  await aviso.screenshot({ path: `${c.CAPTURAS}/identificacion-3-inicio.png` });
  await Promise.all([cel.waitForURL(/\/viajes\?falta=identificacion$/), aviso.locator("a").click()]);
  t = await c.texto(cel);
  const tarjetas = cel.locator("[data-tour=lista-viajes] li");
  c.ok((await tarjetas.count()) === 2 && t.includes("⚠️ 1 sin patente ni chasis") && t.includes("⚠️ 2 sin patente ni chasis"),
    "«Ver cuáles» muestra solo los 2 viajes con autos pendientes, cada uno con cuántos");
  c.ok(t.includes("Filtrar (1 filtro)"), "El filtro cuenta en «Filtrar (1 filtro)»");
  c.ok(await c.sinScrollHorizontal(cel), "Viajes filtrados, sin scroll horizontal a 375 px");
  await cel.screenshot({ path: `${c.CAPTURAS}/identificacion-4-viajes-cel.png`, fullPage: true });

  // 3. Computadora: la tabla marca el número de autos y el chip del filtro está a la vista
  const pc = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(pc, "dueno@demo.com");
  await pc.goto(`${c.APP}/viajes?falta=identificacion`);
  await c.texto(pc);
  const filas = pc.locator("table tbody tr");
  c.ok((await filas.count()) === 2, "Computadora: la tabla filtrada tiene los 2 viajes");
  c.ok((await pc.locator("table [title='2 autos sin patente ni chasis']").count()) === 1 && (await pc.locator("table [title='1 auto sin patente ni chasis']").count()) === 1,
    "En la celda «Autos»: «⚠️ 2» y «⚠️ 1» con el texto completo para lectores de pantalla");
  c.ok(await pc.locator("input[name=falta]").isChecked(), "El chip «⚠️ Falta patente o chasis» queda marcado");
  c.ok(await c.sinScrollHorizontal(pc), "Viajes filtrados, sin scroll horizontal a 1280 px");
  await pc.screenshot({ path: `${c.CAPTURAS}/identificacion-5-viajes-pc.png`, fullPage: true });
  // Sin el filtro, la marca sigue en las filas
  await pc.goto(`${c.APP}/viajes`);
  c.ok((await pc.locator("table [title='2 autos sin patente ni chasis']").count()) === 1, "Sin filtrar, el viaje #12 igual lleva «⚠️ 2»");

  // 4. Entrega sin firma bloqueada en el viaje #12 (la base tampoco deja)
  await cel.goto(`${c.APP}/viajes/${V12}`);
  await c.texto(cel);
  t = await c.texto(cel);
  c.ok(t.includes("2 autos sin patente ni chasis: te lo vamos a pedir al entregar."), "Debajo de «Entregar con firma»: te lo vamos a pedir al entregar");
  // (está dentro de «Otras opciones», plegado: se lee el texto aunque no se vea)
  const otras = (await cel.locator("details:has(summary:has-text('Otras opciones'))").textContent()).replace(/\s+/g, " ");
  c.ok(otras.includes("Antes de entregar, cargá patente o chasis de:") && otras.includes("Porsche 911 Carrera (Colección Ruiz (ficticia))") && otras.includes("Ford Mustang GT (Equipo Rally Andino (ficticio))"),
    "«Marcar entregado sin firma» lista los autos que faltan, con su cliente");
  c.ok(await cel.locator("button[aria-label='Entregado: Porsche 911 Carrera']").first().isDisabled(), "«Entregado» sin firma deshabilitado para el auto sin identificar");
  c.ok(await cel.locator("form:has(input[name=fecha_entrega]) button[aria-label$='para confirmar']").isDisabled(), "«Marcar entregado sin firma (todos)» deshabilitado");
  await cel.screenshot({ path: `${c.CAPTURAS}/identificacion-6-sin-firma.png`, fullPage: true });
  // «Cargar ahora» desde «Otras opciones» abre directo el formulario de la tarjeta del auto (un toque)
  await cel.click("summary:has-text('Otras opciones')");
  await cel.click("button[aria-label='Cargar ahora la patente o el chasis de Porsche 911 Carrera']");
  await cel.locator("input[aria-label='N.º de chasis del auto Porsche 911 Carrera']").waitFor();
  c.ok(await cel.locator("input[aria-label='N.º de chasis del auto Porsche 911 Carrera']").isVisible(), "«Cargar ahora» en Otras opciones abre el formulario del auto con un toque");

  // 5. Entrega con firma desde la app (computadora): bloqueada hasta cargar el chasis
  await pc.goto(`${c.APP}/viajes/${V12}/entregar`);
  const grupo = pc.locator("section[aria-label^='Entrega a Colección Ruiz']");
  if ((await grupo.locator("button:has-text('Entregar con firma')").count()) > 0) await grupo.locator("button:has-text('Entregar con firma')").click();
  t = await grupo.innerText();
  c.ok(t.includes("Falta el N.º de chasis de Porsche 911 Carrera 2023. Cargalo arriba o destildalo para entregar los otros."), "Entrega con firma: el texto de bloqueo nombra el auto");
  // En la computadora (mouse) «Guardar entrega» es un botón común; en el celular, el deslizable
  c.ok(await grupo.locator("button:visible:has-text('Guardar entrega')").isDisabled(), "«Guardar entrega» queda bloqueado");
  c.ok(t.includes("Lo encontrás en el parabrisas, abajo a la izquierda"), "Ayuda de dónde encontrar el chasis");
  await pc.screenshot({ path: `${c.CAPTURAS}/identificacion-7-entregar-bloqueado.png`, fullPage: true });
  await grupo.locator("input[aria-label='N.º de chasis de Porsche 911 Carrera 2023']").fill("wp0zzz99zts392124");
  c.ok(!(await grupo.innerText()).includes("Falta el N.º de chasis"), "Al cargar el chasis, se desbloquea");
  await grupo.locator("input[autocapitalize=words]").fill("Laura Ruiz");
  await grupo.locator("input[inputmode=numeric]").fill("28.111.222");
  await firmar(pc, grupo);
  // Reintento: el chasis se guarda pero la constancia falla (el viaje se cerró justo en ese momento).
  // Al volver a intentar, con la misma firma, anda: no dice «El auto cambió…».
  c.sql(`update viajes set estado = 'cerrado' where id = '${V12}'`);
  await grupo.locator("button:visible:has-text('Guardar entrega')").click();
  await grupo.locator("[role=alert]").waitFor();
  c.ok(vinDe(PORSCHE) === "WP0ZZZ99ZTS392124" && c.sql(`select count(*) from constancias where viaje_id = '${V12}'`) === "0",
    "Si la constancia falla, el chasis ya quedó cargado (y no hay constancia)");
  c.sql(`update viajes set estado = 'en_viaje' where id = '${V12}'`);
  await grupo.locator("button:visible:has-text('Guardar entrega')").click();
  await pc.locator("[role=status]:has-text('Constancia N°')").waitFor();
  t = await c.texto(pc);
  c.ok(!t.includes("El auto cambió") && !t.includes("Quedó así"), "El reintento con el mismo chasis anda sin volver a firmar y sin avisos");
  c.ok(vinDe(PORSCHE) === "WP0ZZZ99ZTS392124", "El chasis se guarda normalizado y el auto queda entregado");
  c.ok(c.sql(`select count(*) from auditoria where tabla = 'vehiculos' and despues ->> 'vin' = 'WP0ZZZ99ZTS392124'`) === "1", "La carga queda en la auditoría");
  await Promise.all([pc.waitForURL(/\/constancias\/\d+$/), pc.click("a:has-text('Ver la constancia')")]);
  t = await c.texto(pc);
  c.ok(t.includes("N.º de chasis …392124") && !/\bVIN\b/.test(t), "La constancia sale con el chasis (tapado: «…392124»)");

  // 6. Link del chofer: retiro con chasis; la oficina lo cargó mientras tanto → «Quedó ese»
  const chofer = await c.nuevaPagina(navegador);
  await chofer.goto(`${c.APP}/entrega/${TOKEN}`);
  await chofer.evaluate(() => {
    Object.defineProperty(navigator, "geolocation", { configurable: true, value: { getCurrentPosition: (_ok, error) => error({ code: 1, message: "Sin permiso" }) } });
  });
  const retiro = chofer.locator("section[aria-label='Retiro de autos']");
  await retiro.waitFor();
  c.ok((await retiro.innerText()).includes("Falta N.º de chasis"), "Retiro: el auto sin datos dice «Falta N.º de chasis»");
  await retiro.locator("button[aria-label^='Retirar Ford Mustang GT']").click();
  c.ok((await retiro.innerText()).includes("Si no lo cargás ahora, te lo vamos a pedir en la entrega."), "Retiro: no bloquea, avisa que se pide en la entrega");
  await retiro.locator("input[aria-label='N.º de chasis de Ford Mustang GT 1967']").fill("1FA6P8CF5L5100001");
  c.ok(await c.sinScrollHorizontal(chofer), "Retiro con el campo de chasis, sin scroll horizontal a 375 px");
  await chofer.screenshot({ path: `${c.CAPTURAS}/identificacion-8-retiro.png`, fullPage: true });
  // La oficina carga otro chasis mientras el chofer escribía: la base no lo pisa
  c.sql(`update vehiculos set vin = '1FA6P8CF5L5999999' where id = (select vehiculo_id from items_viaje where id = '${MUSTANG}')`);
  await c.deslizar(chofer, "Confirmar retiro", retiro);
  await retiro.locator("[role=status]:has-text('retirado a las')").waitFor({ timeout: 20000 });
  c.ok((await retiro.innerText()).includes("La oficina ya había cargado el N.º de chasis …999999. Quedó ese."), "Carrera con la oficina: «La oficina ya había cargado el N.º de chasis …999999. Quedó ese.»");
  c.ok(vinDe(MUSTANG) === "1FA6P8CF5L5999999", "No se pisó lo que cargó la oficina");

  // 7. Entrega en el link: el chasis se ve tapado, sin campos para cambiarlo, y se entrega
  await chofer.reload();
  const grupoChofer = chofer.locator("section[aria-label^='Entrega a Equipo Rally Andino']");
  if ((await grupoChofer.locator("button:has-text('Entregar con firma')").count()) > 0) await grupoChofer.locator("button:has-text('Entregar con firma')").click();
  t = await grupoChofer.innerText();
  c.ok(t.includes("N.º de chasis …999999") && t.includes("Chequeá que termine igual que la plaquita del auto. ¿No coincide? Avisale a la oficina."), "El chofer ve el chasis tapado y qué chequear");
  c.ok((await grupoChofer.locator("input[aria-label^='N.º de chasis']").count()) === 0, "Sin campos para cambiar un chasis ya cargado");
  c.ok(!(await chofer.locator("main").innerText()).includes("1FA6P8CF5L5999999") && !/\bVIN\b/.test(t), "El link nunca muestra el chasis completo ni dice VIN");
  await grupoChofer.locator("input[autocapitalize=words]").fill("Pedro Andino");
  await grupoChofer.locator("input[inputmode=numeric]").fill("31.222.333");
  await firmar(chofer, grupoChofer);
  await chofer.screenshot({ path: `${c.CAPTURAS}/identificacion-9-link-entrega.png`, fullPage: true });
  await c.deslizar(chofer, "Guardar entrega", grupoChofer);
  await chofer.locator("[role=status]:has-text('Constancia N°')").waitFor();
  c.ok(c.sql(`select fecha_entrega is not null from items_viaje where id = '${MUSTANG}'`) === "t", "El chofer entrega el auto identificado");

  // 8. Cuando no queda ninguno: Inicio sin la fila y el filtro con su estado vacío
  c.sql(`update vehiculos set vin = 'WAUZZZ4G1EN000001' where id = (select vehiculo_id from items_viaje where viaje_id = '${viaje}')`);
  c.ok(pendientes() === 0, "Ya no quedan autos sin patente ni chasis");
  await pc.goto(`${c.APP}/viajes?falta=identificacion`);
  t = await c.texto(pc);
  c.ok(t.includes("Todos los autos tienen patente o chasis.") && t.includes("Ver todos los viajes"), "Filtro sin resultados: «Todos los autos tienen patente o chasis.»");
  await pc.screenshot({ path: `${c.CAPTURAS}/identificacion-10-vacio.png`, fullPage: true });
  await pc.goto(`${c.APP}/`);
  await c.texto(pc);
  c.ok((await pc.locator("section[aria-label='Autos sin patente ni chasis']").count()) === 0, "Inicio ya no muestra la fila");

  await navegador.close();
  c.terminar();
})();
