// Link de seguimiento del cliente (entrega 3): uno por cliente. Desde la ficha y desde el viaje,
// «📍 Mandar seguimiento» abre WhatsApp con el link; el cliente lo abre sin usuario y ve sus autos
// (en camino y entregados) sin precios, chofer, número de viaje, direcciones, DNI ni chasis completo.
// «Link nuevo» deja el viejo sin andar. El WhatsApp de la empresa se carga en Configuración.
// A 375 px (Rodrigo y el cliente en el celular) y a 1280 px (administración).
const c = require("./comun.cjs");

const EMPRESA = "00000000-0000-4000-8000-000000000001";
const NORTE = "3341aa03-7be5-5a2d-81c7-cf14cd71e52a";
const RUIZ = "054b3dd0-0181-583c-b14b-9f4bd8f506b4";
const LARGO = "eeeeeeee-0000-4000-8000-0000000000aa"; // cliente con un nombre de 61 letras
const VACIO = "eeeeeeee-0000-4000-8000-0000000000ab"; // cliente sin autos, con link
const NOMBRE_LARGO = "Concesionaria de Autos de Colección del Gran Buenos Aires SRL";
const MODELO_LARGO = "AMG GT Black Series Edición 2025 Especial";
const TOKEN_VACIO = "cd".repeat(32);
const TOKEN_CONSTANCIA = "ef".repeat(32);
const NOMBRE_EMPRESA = c.sql(`select nombre from public.empresas where id = '${EMPRESA}'`);
// Una firma de verdad (PNG chico): el PDF de la constancia la dibuja
const FIRMA = "'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAlgAAADwCAYAAADcthp2AAACRUlEQVR42u3BMQEAAADCoPVPbQwfoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHgay2gAAWZOb6AAAAAASUVORK5CYII='";
const V = (n) => `eeeeeeee-0000-4000-8000-0000000000${n}`;
const fechaCorta = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}${iso.slice(0, 4) === c.hoyAR.slice(0, 4) ? "" : `/${iso.slice(0, 4)}`}`;

// --- Datos: viajes de Norte en todos los estados, con valores únicos que nunca tienen que salir ---
c.sql(`update public.clientes set whatsapp = '5491164552139' where id = '${NORTE}'`);
c.sql(`update public.clientes set whatsapp = null where id = '${RUIZ}'`);
c.sql(`insert into public.clientes (id, empresa_id, nombre) values ('${LARGO}', '${EMPRESA}', '${NOMBRE_LARGO}'), ('${VACIO}', '${EMPRESA}', 'Cliente Sin Autos')`);
c.sql(`insert into public.seguimiento_links (empresa_id, cliente_id, token, vence) values ('${EMPRESA}', '${VACIO}', '${TOKEN_VACIO}', public.hoy_ar() + 30)`);
c.sql(`insert into public.choferes (id, empresa_id, nombre) values ('${V("f1")}', '${EMPRESA}', 'Chofer Inconfundible')`);
c.sql(`insert into public.viajes (id, empresa_id, fecha_salida, fecha_llegada_estimada, origen, destino, estado, chofer_id) values
  ('${V("a1")}', '${EMPRESA}', '${c.dias(2)}', '${c.dias(4)}', 'Av. del Libertador 15.000, San Isidro', 'Córdoba', 'programado', '${V("f1")}'),
  ('${V("a2")}', '${EMPRESA}', '${c.dias(-5)}', '${c.dias(-2)}', 'Pilar', 'Mendoza', 'en_viaje', null),
  ('${V("a3")}', '${EMPRESA}', '${c.hoyAR}', null, 'Tigre', 'Rosario', 'en_retiro', null),
  ('${V("a4")}', '${EMPRESA}', '${c.dias(6)}', '${c.dias(8)}', 'Escobar', 'Salta', 'reprogramado', null),
  ('${V("a5")}', '${EMPRESA}', '${c.dias(-12)}', '${c.dias(-8)}', 'Campana', 'Tucumán', 'entregado', null)`);
c.sql(`insert into public.vehiculos (id, empresa_id, cliente_id, marca, modelo, dominio, vin) values
  ('${V("b1")}', '${EMPRESA}', '${NORTE}', 'Porsche', '911 GT3', 'AB123CD', null),
  ('${V("b2")}', '${EMPRESA}', '${NORTE}', 'Ferrari', 'F40', null, 'WP0ZZZ99ZTS392124'),
  ('${V("b3")}', '${EMPRESA}', '${NORTE}', 'Mercedes-Benz', '${MODELO_LARGO}', 'AH777GG', null),
  ('${V("b4")}', '${EMPRESA}', '${NORTE}', 'Alfa Romeo', 'Giulia', 'AE222BB', null),
  ('${V("c1")}', '${EMPRESA}', '${RUIZ}', 'Mercedes', '300 SL', 'AG666FF', null),
  ('${V("c2")}', '${EMPRESA}', '${LARGO}', 'Ford', 'Mustang', 'AG777GG', null)`);
c.sql(`insert into public.vehiculos (id, empresa_id, cliente_id, marca, modelo, dominio)
  select ('eeeeeeee-0000-4000-9000-' || lpad(n::text, 12, '0'))::uuid, '${EMPRESA}', '${NORTE}', 'Entregado', 'N' || n, 'ZZ' || lpad(n::text, 3, '0') || 'AA' from generate_series(1, 7) n`);
c.sql(`insert into public.items_viaje (id, empresa_id, viaje_id, cliente_id, vehiculo_id, precio_centavos, entrega_direccion) values
  ('${V("d1")}', '${EMPRESA}', '${V("a1")}', '${NORTE}', '${V("b1")}', 98765400, 'Calle Secreta 4321'),
  ('${V("d2")}', '${EMPRESA}', '${V("a2")}', '${NORTE}', '${V("b2")}', 1000, null),
  ('${V("d3")}', '${EMPRESA}', '${V("a3")}', '${NORTE}', '${V("b3")}', 1000, null),
  ('${V("d4")}', '${EMPRESA}', '${V("a4")}', '${NORTE}', '${V("b4")}', 1000, null),
  ('${V("e1")}', '${EMPRESA}', '${V("a1")}', '${RUIZ}', '${V("c1")}', 1000, null),
  ('${V("e2")}', '${EMPRESA}', '${V("a1")}', '${LARGO}', '${V("c2")}', 1000, null)`);
c.sql(`insert into public.items_viaje (id, empresa_id, viaje_id, cliente_id, vehiculo_id, precio_centavos, fecha_entrega)
  select ('eeeeeeee-0000-4000-9100-' || lpad(n::text, 12, '0'))::uuid, '${EMPRESA}', '${V("a5")}', '${NORTE}', ('eeeeeeee-0000-4000-9000-' || lpad(n::text, 12, '0'))::uuid, 1000, public.hoy_ar() - n
  from generate_series(1, 7) n`);
// La constancia del entregado más nuevo (con el DNI de quien recibió, que no tiene que salir)
c.sql(`insert into public.constancias (id, empresa_id, viaje_id, cliente_id, receptor_nombre, receptor_dni, firma, fecha, registrado_por, token, token_vence)
  values ('${V("c9")}', '${EMPRESA}', '${V("a5")}', '${NORTE}', 'Receptor Inconfundible', '30999888', ${FIRMA}, public.hoy_ar() - 1,
          'aaaaaaaa-0000-4000-8000-000000000001', '${TOKEN_CONSTANCIA}', public.hoy_ar() + 90)`);
c.sql(`insert into public.constancia_items (constancia_id, item_id, empresa_id) values ('${V("c9")}', 'eeeeeeee-0000-4000-9100-000000000001', '${EMPRESA}')`);
// Ya mandada al cliente (si no, la página no la ofrece: pruebas_seguimiento.sql 5a)
c.sql(`insert into public.constancia_envios (empresa_id, constancia_id, canal, con_destinatario, enviado_por) values ('${EMPRESA}', '${V("c9")}', 'whatsapp', true, 'aaaaaaaa-0000-4000-8000-000000000001')`);
const CODIGO_VP = c.codigo(Number(c.sql(`select numero from public.viajes where id = '${V("a1")}'`)));

/** Intercepta WhatsApp: no sale a internet, se guarda la dirección para revisarla. */
async function capturarWhatsApp(page) {
  const abiertos = [];
  await page.context().route("https://wa.me/**", (ruta) => {
    abiertos.push(ruta.request().url());
    return ruta.fulfill({ status: 200, contentType: "text/html", body: "<p>WhatsApp</p>" });
  });
  return abiertos;
}
const textoWa = (url) => decodeURIComponent((url ?? "").split("?text=")[1] ?? "");
const tokenDe = (texto) => (/\/seguimiento\/([0-9a-f]{64})/.exec(texto) ?? [])[1] ?? "";
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
async function esperarLargo(lista, n) {
  for (let i = 0; i < 50 && lista.length < n; i++) await esperar(200);
}

/** Todo lo que se toca en main mide 44 px o más. */
async function chicos(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll("main a, main button, main summary")]
      .filter((e) => e.getClientRects().length > 0)
      .map((e) => ({ t: e.textContent.trim().slice(0, 30), h: e.getBoundingClientRect().height }))
      .filter((x) => x.h < 44),
  );
}

/** Lo que nunca tiene que aparecer en la página pública (ni en el HTML). */
const PROHIBIDOS_HTML = ["AB123CD", "AB 123 CD", "Libertador", "15.000", "987.654", "98765400", "Calle Secreta", "Inconfundible", "30999888", "WP0ZZZ99ZTS392124", "Concesionaria Norte", "Mosquito", CODIGO_VP, NORTE];

(async () => {
  const navegador = await c.abrirNavegador();

  // ---------------------------------------------------------------------------------------------
  // A. Rodrigo (375 px) manda el seguimiento desde la ficha del cliente: 1 toque → WhatsApp
  // ---------------------------------------------------------------------------------------------
  const cel = await c.nuevaPagina(navegador);
  const waCel = await capturarWhatsApp(cel);
  await c.entrar(cel, "dueno@demo.com");
  await cel.goto(`${c.APP}/clientes/${NORTE}`);
  const tFicha = await c.texto(cel);
  const boton = cel.locator(`button[data-mandar-seguimiento='${NORTE}']`);
  c.ok(/📍\s*Mandar seguimiento/.test(await boton.innerText()) && tFicha.includes("a 11 6455-2139"), "Ficha: «📍 Mandar seguimiento» con el número al que va");
  c.ok((await boton.boundingBox()).height >= 48 && (await boton.boundingBox()).width >= 300, "El botón mide 48 px y va a todo el ancho a 375 px");
  c.ok((await cel.locator("button:has-text('Link nuevo')").count()) === 0, "Sin link todavía, no hay «Link nuevo»");
  c.ok(await c.sinScrollHorizontal(cel), "Ficha sin scroll horizontal a 375 px");
  await cel.screenshot({ path: `${c.CAPTURAS}/61-ficha-375.png`, fullPage: true });
  await boton.click();
  await esperarLargo(waCel, 1);
  const msj1 = textoWa(waCel[0]);
  const token1 = tokenDe(msj1);
  c.ok((waCel[0] ?? "").startsWith("https://wa.me/5491164552139?text="), "Abre WhatsApp al número del cliente");
  c.ok(msj1.startsWith(`Hola Concesionaria Norte, te paso el link para seguir tus autos con ${NOMBRE_EMPRESA}:`) && msj1.endsWith("Es el mismo link para todos tus viajes: guardalo.") && token1.length === 64,
    "El mensaje de la ficha lleva el link /seguimiento/…");
  c.ok(c.sql(`select count(*) || '/' || bool_and(ultimo_envio_en is not null) from public.seguimiento_links where cliente_id = '${NORTE}' and anulado_en is null`) === "1/true",
    "La base creó un link para el cliente y anotó el envío");
  c.ok(c.sql(`select count(*) from public.auditoria where tabla = 'seguimiento_links' and (despues::text like '%${token1}%')`) === "0", "La auditoría no guarda el token");

  // ---------------------------------------------------------------------------------------------
  // B. El cliente abre el link sin usuario (375 px): sus autos en camino y entregados
  // ---------------------------------------------------------------------------------------------
  const cliente = await c.nuevaPagina(navegador);
  const resp = await cliente.goto(`${c.APP}/seguimiento/${token1}`);
  const h = resp.headers();
  c.ok(h["referrer-policy"] === "no-referrer" && (h["cache-control"] ?? "").includes("no-store") && h["x-robots-tag"] === "noindex, nofollow",
    `Encabezados: no-referrer, no-store y X-Robots-Tag (${h["referrer-policy"]}; ${h["cache-control"]}; ${h["x-robots-tag"]})`);
  const html = await cliente.content();
  c.ok((await cliente.title()) === "Seguimiento de tus autos · TrakRoad" && /<meta name="robots" content="noindex, nofollow"/.test(html), "Título genérico (sin datos personales) y noindex, nofollow");
  const tPub = await c.texto(cliente);
  const enCamino = await cliente.locator("section[aria-labelledby=en-camino] h3").allInnerTexts();
  c.ok(tPub.includes(NOMBRE_EMPRESA) && tPub.includes("Seguimiento de tus autos") && /Actualizado el \d{2}\/\d{2} a las \d{2}:\d{2}/.test(tPub), "Encabezado: empresa, título y hora de actualización");
  c.ok(tPub.includes("En camino (4)") && JSON.stringify(enCamino) === JSON.stringify(["Ferrari F40", "Porsche 911 GT3", "Alfa Romeo Giulia", `Mercedes-Benz ${MODELO_LARGO}`]),
    `En camino (4) por llegada estimada, sin fecha al final: ${enCamino.join(" | ")}`);
  c.ok(tPub.includes("Demorado") && tPub.includes(`Estaba estimada para el ${fechaCorta(c.dias(-2))} y todavía no llegó. Para saber más, comunicate con ${NOMBRE_EMPRESA}.`) && tPub.includes("Chasis …392124"),
    "Llegada estimada vencida: «Demorado» con su texto (sin WhatsApp de la empresa, «comunicate con»); sin patente, el chasis enmascarado");
  c.ok(tPub.includes("Programado") && tPub.includes(`Sale el ${fechaCorta(c.dias(2))} · Llegada estimada: ${fechaCorta(c.dias(4))}`) && tPub.includes("Patente …3CD") && tPub.includes("San Isidro → Córdoba"),
    "Programado: salida, llegada estimada, patente parcial (…3CD) y recorrido solo con localidades (de «Av. del Libertador 15.000, San Isidro», «San Isidro»)");
  c.ok(tPub.includes("Nueva fecha") && tPub.includes(`Nueva salida: ${fechaCorta(c.dias(6))} · Llegada estimada: ${fechaCorta(c.dias(8))}`), "Reprogramado: «Nueva fecha» con la nueva salida");
  c.ok(tPub.includes("Lo estamos retirando") && tPub.includes("Llegada estimada: a confirmar"), "En retiro sin llegada: «Lo estamos retirando» y «a confirmar»");
  c.ok(tPub.includes("Es estimada: si cambia, te avisamos."), "Aclaración debajo de las llegadas estimadas");
  const entregadosVisibles = await cliente.locator("section[aria-labelledby=entregados] > section h3").allInnerTexts();
  c.ok(tPub.includes("Entregados (últimos 30 días)") && JSON.stringify(entregadosVisibles) === JSON.stringify(["Entregado N1", "Entregado N2", "Entregado N3", "Entregado N4", "Entregado N5"]) && tPub.includes("Ver 2 entregados más"),
    `Entregados del más nuevo al más viejo, 5 a la vista y «Ver 2 entregados más» (${entregadosVisibles.join(", ")})`);
  c.ok(tPub.includes(`Entregado el ${fechaCorta(c.dias(-1))}`), "Chip «Entregado el dd/mm»");
  const linkConstancia = cliente.locator("a:has-text('Ver constancia de entrega')");
  c.ok((await linkConstancia.count()) === 1 && (await linkConstancia.getAttribute("href")) === `/constancia/${TOKEN_CONSTANCIA}`, "Link a la constancia vigente del auto entregado (uno solo)");
  c.ok(!tPub.includes("Escribirle a") && tPub.includes(`Si tenés dudas, comunicate con ${NOMBRE_EMPRESA}.`) && tPub.includes("Hecho con TrakRoad"), "Sin WhatsApp de la empresa: sin botón y el pie lo dice; «Hecho con TrakRoad»");
  const filtrados = PROHIBIDOS_HTML.filter((p) => html.includes(p));
  c.ok(filtrados.length === 0 && !tPub.includes("$") && !/V-\d{4}/.test(tPub), `El HTML no tiene precios, $, la calle del origen, la patente completa, dirección, chofer, DNI, chasis completo, nombre del cliente ni código de viaje${filtrados.length ? `: ${filtrados.join(", ")}` : ""}`);
  c.ok(!tPub.includes("Mustang") && !tPub.includes("300 SL"), "No aparecen los autos de otros clientes del mismo viaje");
  c.ok(await c.sinScrollHorizontal(cliente), "Página pública sin scroll horizontal a 375 px (modelo de 41 letras)");
  const chicos375 = await chicos(cliente);
  c.ok(chicos375.length === 0, `Todo lo que se toca mide 44 px o más ${JSON.stringify(chicos375)}`);
  await cliente.screenshot({ path: `${c.CAPTURAS}/61-publica-375.png`, fullPage: true });
  await cliente.locator("summary:has-text('Ver 2 entregados más')").click();
  c.ok((await cliente.locator("section[aria-labelledby=entregados] [data-auto-seguimiento]").count()) === 7, "«Ver 2 entregados más» muestra los otros 2 (sin JavaScript: <details>)");
  const pdf = await cliente.request.get(`${c.APP}/constancia/${TOKEN_CONSTANCIA}`);
  c.ok(pdf.status() === 200 && pdf.headers()["content-type"] === "application/pdf", "El link de la constancia abre el PDF");

  // Vacío e inválido
  await cliente.goto(`${c.APP}/seguimiento/${TOKEN_VACIO}`);
  const tVacio = await c.texto(cliente);
  c.ok(tVacio.includes("No tenés autos en viaje ahora.") && tVacio.includes(`Cuando ${NOMBRE_EMPRESA} cargue un viaje con tus autos, lo vas a ver acá. Guardá este link.`), "Cliente sin autos: el estado vacío");
  await cliente.screenshot({ path: `${c.CAPTURAS}/61-vacio-375.png`, fullPage: true });
  for (const malo of ["f".repeat(64), "abc", "F".repeat(64)]) {
    await cliente.goto(`${c.APP}/seguimiento/${malo}`);
    const t = await c.texto(cliente);
    c.ok(t.includes("Este link ya no está disponible.") && t.includes("Pedile uno nuevo a la transportista que te lo mandó.") && !t.includes(NOMBRE_EMPRESA), `Token «${malo.slice(0, 6)}…» inexistente o mal formado: el mismo mensaje, sin nombre de empresa`);
  }

  // ---------------------------------------------------------------------------------------------
  // C. Configuración → Empresa: el WhatsApp de contacto aparece en la página (solo el dueño)
  // ---------------------------------------------------------------------------------------------
  await cel.goto(`${c.APP}/configuracion/empresa`);
  await c.texto(cel);
  const campoWa = cel.locator("input[name=whatsapp]");
  c.ok((await cel.locator("main").innerText()).includes("WhatsApp para que te escriban los clientes"), "Configuración → Empresa tiene el WhatsApp de contacto");
  await campoWa.fill("123");
  await cel.click("button[type=submit]:has-text('Guardar')");
  await cel.locator("[role=alert]:has-text('Revisá el WhatsApp')").waitFor();
  c.ok(true, "Un WhatsApp sin característica no se guarda");
  await campoWa.fill("11 4444-5555");
  await cel.screenshot({ path: `${c.CAPTURAS}/61-configuracion-375.png`, fullPage: true });
  await Promise.all([cel.waitForURL(/guardada=1/), cel.click("button[type=submit]:has-text('Guardar')")]);
  c.ok(c.sql(`select whatsapp_contacto from public.empresas where id = '${EMPRESA}'`) === "5491144445555", "Se guarda normalizado (5491144445555)");
  c.ok((await cel.locator("input[name=whatsapp]").inputValue()) === "11 4444-5555", "Se muestra como «11 4444-5555»");
  await cliente.goto(`${c.APP}/seguimiento/${token1}`);
  await c.texto(cliente);
  const contacto = cliente.locator("a:has-text('Escribirle a')");
  c.ok(/📲\s*Escribirle a/.test(await contacto.innerText()) && (await contacto.innerText()).includes(`Escribirle a ${NOMBRE_EMPRESA}`) && (await contacto.getAttribute("href")) === `https://wa.me/5491144445555?text=${encodeURIComponent("Hola, te escribo por mis autos.")}`,
    "La página muestra «📲 Escribirle a …» con el WhatsApp de la empresa y el mensaje listo");
  c.ok((await cliente.locator("main").innerText()).includes(`todavía no llegó. Para saber más, escribile a ${NOMBRE_EMPRESA}.`), "Con WhatsApp de la empresa, la demora dice «escribile a»");
  c.ok((await contacto.boundingBox()).height >= 56 && !(await cliente.locator("main").innerText()).includes("Si tenés dudas"), "El botón mide 56 px y el pie ya no pide comunicarse");
  // El administrativo no ve la configuración (la base tampoco lo deja: pruebas_seguimiento.sql)

  // ---------------------------------------------------------------------------------------------
  // D. Administración (1280 px): página pública, Link nuevo y Mandar seguimiento desde el viaje
  // ---------------------------------------------------------------------------------------------
  const pcCliente = await c.nuevaPagina(navegador, { ancho: 1280 });
  await pcCliente.goto(`${c.APP}/seguimiento/${token1}`);
  await c.texto(pcCliente);
  const columna = await pcCliente.locator("main").boundingBox();
  c.ok(columna.width <= 450 && columna.x > 300, `A 1280 px, la misma columna centrada (${Math.round(columna.width)} px)`);
  c.ok(await c.sinScrollHorizontal(pcCliente), "Página pública sin scroll horizontal a 1280 px");
  await pcCliente.screenshot({ path: `${c.CAPTURAS}/61-publica-1280.png`, fullPage: true });

  const pc = await c.nuevaPagina(navegador, { ancho: 1280 });
  const waPc = await capturarWhatsApp(pc);
  await c.entrar(pc, "dueno@demo.com");
  await pc.goto(`${c.APP}/clientes/${NORTE}`);
  await c.texto(pc);
  await pc.click("button:has-text('Link nuevo')");
  const confirmar = pc.locator("form[aria-label='Hacer un link nuevo de seguimiento']");
  const tConf = (await confirmar.innerText()).replace(/\s+/g, " ");
  c.ok(tConf.includes("¿Hacer un link nuevo para Concesionaria Norte (ficticia)?") && tConf.includes("El link que le mandaste antes deja de andar: si lo abre, va a ver «Este link ya no está disponible». Después mandale el nuevo."),
    "«Link nuevo» pide confirmar en la misma pantalla, con lo que pasa");
  await pc.screenshot({ path: `${c.CAPTURAS}/61-link-nuevo-1280.png`, fullPage: true });
  await confirmar.locator("button:has-text('Hacer link nuevo')").click();
  await pc.locator("[role=status]:has-text('Listo, hay un link nuevo. Mandáselo con «Mandar seguimiento».')").waitFor();
  c.ok(true, "Aviso: «Listo, hay un link nuevo…»");
  await cliente.goto(`${c.APP}/seguimiento/${token1}`);
  const tViejo = await c.texto(cliente);
  c.ok(tViejo.includes("Este link ya no está disponible.") && tViejo.includes("Pedile uno nuevo a la transportista que te lo mandó.") && !tViejo.includes("Ferrari"),
    "El link viejo ya no anda: «Este link ya no está disponible»");
  await cliente.screenshot({ path: `${c.CAPTURAS}/61-anulado-375.png`, fullPage: true });
  c.ok(c.sql(`select count(*) || '/' || count(*) filter (where anulado_en is null) from public.seguimiento_links where cliente_id = '${NORTE}'`) === "2/1", "Queda un solo link vigente (el viejo anulado, no borrado)");

  // Desde el viaje: un renglón por cliente; Norte con su número y los autos de este viaje
  await pc.goto(`${c.APP}/viajes/${V("a1")}`);
  await c.texto(pc);
  const seccion = pc.locator("section[aria-labelledby=seguimiento-clientes]");
  const tSec = (await seccion.innerText()).replace(/\s+/g, " ");
  c.ok(tSec.includes("Seguimiento para los clientes") && tSec.includes("Concesionaria Norte (ficticia)") && tSec.includes("Colección Ruiz (ficticia)") && tSec.includes(NOMBRE_LARGO)
    && (await seccion.locator("button[data-mandar-seguimiento]").count()) === 3, "Viaje: «Seguimiento para los clientes» con un renglón por cliente");
  const filaNorte = seccion.locator("li", { hasText: "Concesionaria Norte" });
  const nombreBox = await filaNorte.locator("p").first().boundingBox();
  const botonBox = await filaNorte.locator("button").boundingBox();
  c.ok(botonBox.x > nombreBox.x + nombreBox.width - 1 && Math.abs(botonBox.y - nombreBox.y) < 40, "A 1280 px, el nombre a la izquierda y el botón a la derecha");
  c.ok(await c.sinScrollHorizontal(pc), "Viaje sin scroll horizontal a 1280 px");
  await pc.screenshot({ path: `${c.CAPTURAS}/61-viaje-1280.png`, fullPage: true });
  await filaNorte.locator("button").click();
  await esperarLargo(waPc, 1);
  const msj2 = textoWa(waPc[0]);
  const token2 = tokenDe(msj2);
  c.ok((waPc[0] ?? "").startsWith("https://wa.me/5491164552139?text=") && msj2.startsWith("Hola Concesionaria Norte, podés seguir tu Porsche 911 GT3 en este link:")
    && msj2.endsWith(`Es el mismo para todos tus viajes con ${NOMBRE_EMPRESA}: guardalo.`), "Desde el viaje: el mensaje nombra los autos del cliente en ese viaje");
  c.ok(token2.length === 64 && token2 !== token1 && token2 === c.sql(`select token from public.seguimiento_links where cliente_id = '${NORTE}' and anulado_en is null`), "Lleva el link nuevo (el vigente)");
  await pc.goto(`${c.APP}/viajes/${V("a1")}`);
  await c.texto(pc);
  await pc.locator("section[aria-labelledby=seguimiento-clientes] li", { hasText: "Colección Ruiz" }).locator("button").click();
  await esperarLargo(waPc, 2);
  c.ok((waPc[1] ?? "").startsWith("https://wa.me/?text=") && textoWa(waPc[1]).startsWith("Hola Colección Ruiz, podés seguir tu Mercedes 300 SL"), "Cliente sin número: WhatsApp se abre para elegir el contacto");
  await cliente.goto(`${c.APP}/seguimiento/${token2}`);
  c.ok((await c.texto(cliente)).includes("En camino (4)"), "El link nuevo anda");

  // El viaje a 375 px: el botón a todo el ancho, debajo del nombre largo
  await cel.goto(`${c.APP}/viajes/${V("a1")}`);
  await c.texto(cel);
  const filaLarga = cel.locator("section[aria-labelledby=seguimiento-clientes] li", { hasText: "Gran Buenos Aires" });
  const bLargo = await filaLarga.locator("button").boundingBox();
  c.ok(bLargo.width >= 300 && bLargo.height >= 48, "A 375 px, «Mandar seguimiento» a todo el ancho debajo del nombre (61 letras)");
  c.ok(await c.sinScrollHorizontal(cel), "Viaje sin scroll horizontal a 375 px");
  await filaLarga.scrollIntoViewIfNeeded();
  await cel.screenshot({ path: `${c.CAPTURAS}/61-viaje-375.png`, fullPage: true });

  // Ficha a 1280 px: con link vigente aparece «Link nuevo»
  await pc.goto(`${c.APP}/clientes/${NORTE}`);
  await c.texto(pc);
  c.ok((await pc.locator("button:has-text('Link nuevo')").count()) === 1 && (await pc.locator(`button[data-mandar-seguimiento='${NORTE}']`).boundingBox()).width < 400, "Ficha a 1280 px: botón de ancho justo y «Link nuevo»");
  await pc.screenshot({ path: `${c.CAPTURAS}/61-ficha-1280.png`, fullPage: true });
  c.ok((await pc.locator("#ayuda-activo").innerText()) === "Si lo desactivás, el link de seguimiento queda en pausa; si lo volvés a activar, vuelve a andar.", "La ficha avisa que desactivar pone el link en pausa");

  // Formularios de viaje: el aviso de que el cliente ve la ciudad
  const AYUDA_LUGAR = "El cliente ve la ciudad en su link de seguimiento: no cargues direcciones acá.";
  await pc.goto(`${c.APP}/viajes/${V("a1")}/editar`);
  await c.texto(pc);
  c.ok((await pc.locator("[data-ayuda-lugar]").innerText()) === AYUDA_LUGAR, "Editar viaje: debajo de origen y destino, «El cliente ve la ciudad…»");
  await pc.goto(`${c.APP}/viajes/nuevo`);
  await c.texto(pc);
  const otra = pc.locator("button:has-text('Otra ruta')");
  if (await otra.count()) await otra.first().click();
  c.ok((await pc.locator("[data-ayuda-lugar]").innerText()) === AYUDA_LUGAR, "Nuevo viaje: el mismo aviso debajo de origen y destino");

  // Un cliente desactivado no tiene botón (su link está en pausa); la ficha lo avisa
  c.sql(`update public.clientes set activo = false where id = '${LARGO}'`);
  await pc.goto(`${c.APP}/viajes/${V("a1")}`);
  await c.texto(pc);
  c.ok((await pc.locator("section[aria-labelledby=seguimiento-clientes] button[data-mandar-seguimiento]").count()) === 2
    && !(await pc.locator("section[aria-labelledby=seguimiento-clientes]").innerText()).includes("Gran Buenos Aires"), "Viaje: el cliente desactivado no tiene «Mandar seguimiento»");
  // Un viaje entregado hace más de los días de la empresa: sin la sección (sus autos ya no salen)
  c.sql(`update public.empresas set seguimiento_entregados_dias = 1 where id = '${EMPRESA}'`);
  await pc.goto(`${c.APP}/viajes/${V("a5")}`);
  await c.texto(pc);
  const filasViejo = await pc.locator("section[aria-labelledby=seguimiento-clientes] li").count();
  c.sql(`update public.empresas set seguimiento_entregados_dias = 30 where id = '${EMPRESA}'`);
  await pc.goto(`${c.APP}/viajes/${V("a5")}`);
  await c.texto(pc);
  c.ok(filasViejo === 1 && (await pc.locator("section[aria-labelledby=seguimiento-clientes] li").count()) === 1, "Viaje entregado: el botón está mientras algún auto se ve en la página (con 1 día, el entregado ayer)");
  c.sql(`update public.items_viaje set fecha_entrega = public.hoy_ar() - 40 where viaje_id = '${V("a5")}'`);
  await pc.goto(`${c.APP}/viajes/${V("a5")}`);
  await c.texto(pc);
  c.ok((await pc.locator("section[aria-labelledby=seguimiento-clientes]").count()) === 0, "Viaje entregado hace más de 30 días: sin «Seguimiento para los clientes»");

  // Un viaje cancelado no tiene la sección; el chofer (con usuario) no ve nada
  c.sql(`insert into public.viajes (id, empresa_id, fecha_salida, origen, destino, estado) values ('${V("a6")}', '${EMPRESA}', '${c.dias(3)}', 'A', 'B', 'cancelado')`);
  c.sql(`insert into public.items_viaje (empresa_id, viaje_id, cliente_id, precio_centavos) values ('${EMPRESA}', '${V("a6")}', '${NORTE}', 1)`);
  await pc.goto(`${c.APP}/viajes/${V("a6")}`);
  await c.texto(pc);
  c.ok((await pc.locator("section[aria-labelledby=seguimiento-clientes]").count()) === 0, "Viaje cancelado: sin «Seguimiento para los clientes»");

  for (const p of [cel, cliente, pc, pcCliente]) c.ok(p.errores.length === 0, `Sin errores de JavaScript ${p.errores.join(" | ")}`);
  await navegador.close();
  c.terminar();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
