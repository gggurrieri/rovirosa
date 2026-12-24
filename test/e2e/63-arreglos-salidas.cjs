// Arreglos de próximas salidas: una salida a «25 de Mayo» se publica; con el nombre de la empresa
// largo, el botón del link dice «Escribir por WhatsApp» (en una línea); si el viaje se reprograma
// después de que el cliente pidió, el viaje avisa a quién escribirle con el mensaje armado; y al
// cancelar, el diálogo lista los pedidos que se caen. A 375 px (Rodrigo y el cliente) y a 1280 px.
const c = require("./comun.cjs");

const EMPRESA = "00000000-0000-4000-8000-000000000001";
const NORTE = "3341aa03-7be5-5a2d-81c7-cf14cd71e52a";
const PEREZ = "f48a9120-6439-5000-b13b-a967451ae8d3";
const RUIZ = "054b3dd0-0181-583c-b14b-9f4bd8f506b4";
const DUENO = "aaaaaaaa-0000-4000-8000-000000000001";
const V = (n) => `eeeeeeee-0000-4000-8000-0000000000${n}`;
const TOKEN_NORTE = "cd".repeat(32);
const TOKEN_PEREZ = "de".repeat(32);
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const DIAS_CORTOS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const fechaCorta = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}${iso.slice(0, 4) === c.hoyAR.slice(0, 4) ? "" : `/${iso.slice(0, 4)}`}`;
const dia = (iso) => new Date(`${iso}T12:00:00Z`).getUTCDay();
const diaLargo = (iso) => `${DIAS[dia(iso)]} ${fechaCorta(iso)}`;
const diaCorto = (iso) => `${DIAS_CORTOS[dia(iso)]} ${fechaCorta(iso)}`;
const textoWa = (url) => decodeURIComponent((url ?? "").split("?text=")[1] ?? "");

// --- Datos: empresa con nombre largo, salida a 25 de Mayo con una reserva y un pedido pendiente ---
c.sql(`insert into public.funciones_empresa (empresa_id, funcion, activa, cambiado_por) values ('${EMPRESA}', 'proximas_salidas', true, '${DUENO}')`);
c.sql(`update public.empresas set nombre = 'Transportes Rovirosa e Hijos', whatsapp_contacto = '5491155550000' where id = '${EMPRESA}'`);
c.sql(`update public.clientes set whatsapp = '5491164552139' where id = '${NORTE}'`);
c.sql(`update public.clientes set whatsapp = null where id = '${PEREZ}'`);
c.sql(`insert into public.seguimiento_links (empresa_id, cliente_id, token, vence) values
  ('${EMPRESA}', '${NORTE}', '${TOKEN_NORTE}', public.hoy_ar() + 30), ('${EMPRESA}', '${PEREZ}', '${TOKEN_PEREZ}', public.hoy_ar() + 30)`);
c.sql(`insert into public.unidades (id, empresa_id, nombre, tipo, capacidad_autos) values ('${V("f9")}', '${EMPRESA}', 'Mosquito Grande', 'mosquito', 9)`);
c.sql(`insert into public.viajes (id, empresa_id, fecha_salida, origen, destino, estado, unidad_id, publicar_salida) values
  ('${V("b1")}', '${EMPRESA}', '${c.dias(3)}', 'Pilar', '25 de Mayo', 'programado', '${V("f9")}', true)`);
c.sql(`insert into public.items_viaje (empresa_id, viaje_id, cliente_id, precio_centavos) values ('${EMPRESA}', '${V("b1")}', '${RUIZ}', 50000000)`);
const pedido = (cli, token, lugares, retiro) =>
  c.sql(`insert into public.pedidos_lugar (empresa_id, cliente_id, viaje_id, seguimiento_link_id, lugares, ciudad_retiro, salida_pedida)
    select '${EMPRESA}', '${cli}', '${V("b1")}', id, ${lugares}, '${retiro}', '${c.dias(3)}' from public.seguimiento_links where token = '${token}' returning id`).split("\n")[0];
const RESERVA = pedido(NORTE, TOKEN_NORTE, 2, "Escobar");
pedido(PEREZ, TOKEN_PEREZ, 1, "Tigre");
c.sql(`select set_config('request.jwt.claim.sub', '${DUENO}', true); select public.aprobar_pedido_lugar('${RESERVA}')`);

(async () => {
  const navegador = await c.abrirNavegador();

  // ---------------------------------------------------------------------------------------------
  // A. El cliente (375 px): la salida a 25 de Mayo se ve y el botón entra en una línea
  // ---------------------------------------------------------------------------------------------
  const cliente = await c.nuevaPagina(navegador);
  await cliente.goto(`${c.APP}/seguimiento/${TOKEN_NORTE}`);
  const t = await c.texto(cliente);
  c.ok((await cliente.locator("section[data-salida]").filter({ hasText: "25 de Mayo" }).count()) === 1, "La salida a «25 de Mayo» se publica en el link del cliente");
  const boton = cliente.locator("a[href^='https://wa.me/5491155550000']").first();
  const alto = (await boton.boundingBox())?.height ?? 999;
  c.ok(t.includes("Escribir por WhatsApp") && !t.includes("Escribirle a Transportes"), "Con el nombre largo, el botón dice «Escribir por WhatsApp»");
  c.ok(alto <= 64 && (await c.sinScrollHorizontal(cliente)), `El botón entra en una línea (${alto} px de alto) y no hay scroll horizontal`);
  await cliente.screenshot({ path: `${c.CAPTURAS}/63-cliente-25-de-mayo-375.png`, fullPage: true });

  // ---------------------------------------------------------------------------------------------
  // B. Se reprograma el viaje: Rodrigo (375 px) ve a quién avisarle, con el mensaje armado
  // ---------------------------------------------------------------------------------------------
  c.sql(`update public.viajes set fecha_salida = '${c.dias(5)}', estado = 'reprogramado' where id = '${V("b1")}'`);
  const cel = await c.nuevaPagina(navegador);
  await c.entrar(cel, "dueno@demo.com");
  await cel.goto(`${c.APP}/viajes/${V("b1")}`);
  const aviso = cel.locator("[data-prueba=cambio-fecha]");
  await aviso.waitFor();
  const tAviso = await aviso.innerText();
  c.ok(tAviso.includes("La salida cambió de fecha: avisales") && tAviso.includes(`reserva para el ${diaCorto(c.dias(3))}`) && tAviso.includes(`pedido para el ${diaCorto(c.dias(3))}`),
    "El viaje avisa que la salida cambió y lista la reserva y el pedido con el día que pidieron");
  const avisar = aviso.locator("a:has-text('Avisar por WhatsApp')");
  const href = await avisar.getAttribute("href");
  c.ok((await avisar.count()) === 1 && href.startsWith("https://wa.me/5491164552139?text=") &&
    textoWa(href) === `Hola Concesionaria Norte, te aviso que la salida hacia 25 de Mayo pasó del ${diaLargo(c.dias(3))} al ${diaLargo(c.dias(5))}. Tu reserva de 2 lugares sigue en pie. Si la nueva fecha no te sirve, avisame.`,
    "«Avisar por WhatsApp» a la reserva con el día viejo y el nuevo");
  c.ok(tAviso.includes("Sin WhatsApp cargado: lo ve en su link."), "Quien no tiene WhatsApp: lo ve en su link");
  c.ok(await c.sinScrollHorizontal(cel), "Viaje a 375 px sin scroll horizontal");
  await aviso.scrollIntoViewIfNeeded();
  await cel.screenshot({ path: `${c.CAPTURAS}/63-cambio-fecha-375.png`, fullPage: true });

  // Tocar «Avisar por WhatsApp» lo deja avisado; sin WhatsApp, «Ya lo sabe». Con los dos, el aviso se va.
  await cel.context().route("https://wa.me/**", (ruta) => ruta.fulfill({ status: 200, contentType: "text/html", body: "<p>WhatsApp</p>" }));
  await avisar.click();
  const avisada = () => c.sql(`select coalesce(salida_avisada::text, '-') from public.pedidos_lugar where id = '${RESERVA}'`);
  for (let i = 0; i < 25 && avisada() !== c.dias(5); i++) await new Promise((r) => setTimeout(r, 200));
  c.ok(avisada() === c.dias(5) && c.sql(`select salida_pedida::text from public.pedidos_lugar where id = '${RESERVA}'`) === c.dias(3),
    "«Avisar por WhatsApp» marca la fecha avisada (lo que pidió el cliente no cambia)");
  await cel.goto(`${c.APP}/viajes/${V("b1")}`);
  const aviso2 = cel.locator("[data-prueba=cambio-fecha]");
  await aviso2.waitFor();
  c.ok(!(await aviso2.innerText()).includes("Concesionaria Norte") && (await aviso2.innerText()).includes("Juan Pérez"), "Al recargar, la reserva ya avisada no aparece; queda quien no tiene WhatsApp");
  await aviso2.locator("button:has-text('Ya lo sabe')").click();
  await aviso2.waitFor({ state: "detached" });
  c.ok((await cel.locator("[data-prueba=cambio-fecha]").count()) === 0, "«Ya lo sabe»: el aviso de cambio de fecha desaparece");
  // Se reprograma otra vez: vuelve a pedir aviso, desde el día que ya sabían
  c.sql(`update public.viajes set fecha_salida = '${c.dias(6)}' where id = '${V("b1")}'`);
  await cel.goto(`${c.APP}/viajes/${V("b1")}`);
  const href2 = await cel.locator("[data-prueba=cambio-fecha] a:has-text('Avisar por WhatsApp')").getAttribute("href");
  c.ok(textoWa(href2).includes(`pasó del ${diaLargo(c.dias(5))} al ${diaLargo(c.dias(6))}`), "Reprogramado otra vez: el aviso parte del día que ya le avisaron");
  c.sql(`update public.viajes set fecha_salida = '${c.dias(5)}' where id = '${V("b1")}'`);

  const pc = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(pc, "dueno@demo.com");
  // Captura a 1280 px con el aviso: se vuelve a la fecha original (el cliente sabe el día avisado)
  c.sql(`update public.pedidos_lugar set salida_avisada = null where true`);
  await pc.goto(`${c.APP}/viajes/${V("b1")}`);
  await pc.locator("[data-prueba=cambio-fecha]").waitFor();
  await pc.screenshot({ path: `${c.CAPTURAS}/63-cambio-fecha-1280.png`, fullPage: true });

  // ---------------------------------------------------------------------------------------------
  // C. Cancelar: el diálogo lista los pedidos que se caen y deja avisarles
  // ---------------------------------------------------------------------------------------------
  await cel.goto(`${c.APP}/viajes/${V("b1")}?cancelar=1`);
  const caen = cel.locator("[data-prueba=pedidos-que-se-caen]");
  await caen.waitFor();
  const tCaen = await caen.innerText();
  c.ok(tCaen.includes("También se cancelan 2 pedidos de lugar:") && tCaen.includes("Concesionaria Norte (ficticia)") && tCaen.includes("reserva de 2 lugares") && tCaen.includes("Juan Pérez") && tCaen.includes("pidió 1 lugar"),
    "«Cancelar viaje…» lista la reserva y el pedido que se caen");
  const hrefCanc = await caen.locator("a:has-text('Avisar por WhatsApp')").getAttribute("href");
  c.ok(textoWa(hrefCanc) === `Hola Concesionaria Norte, te aviso que se canceló la salida del ${diaLargo(c.dias(5))} hacia 25 de Mayo, así que tu reserva de 2 lugares queda sin efecto. Si querés, vemos otra fecha.`,
    "El aviso de cancelación sale armado");
  c.ok(await c.sinScrollHorizontal(cel), "Diálogo de cancelar a 375 px sin scroll horizontal");
  await caen.scrollIntoViewIfNeeded();
  await cel.screenshot({ path: `${c.CAPTURAS}/63-cancelar-con-pedidos-375.png`, fullPage: true });
  await cel.click("label:has-text('No aceptó el precio')");
  await Promise.all([cel.waitForURL(/estado=cancelado/), cel.click("text=Sí, cancelar")]);
  c.ok(c.sql(`select string_agg(distinct estado, ',') from public.pedidos_lugar where viaje_id = '${V("b1")}'`) === "cancelado", "Al cancelar, los dos pedidos quedan cancelados");

  // Un viaje sin pedidos: el diálogo no muestra la lista
  c.sql(`insert into public.viajes (id, empresa_id, fecha_salida, origen, destino, estado, unidad_id) values ('${V("b2")}', '${EMPRESA}', '${c.dias(4)}', 'Pilar', 'Rosario', 'programado', '${V("f9")}')`);
  await pc.goto(`${c.APP}/viajes/${V("b2")}?cancelar=1`);
  await pc.locator("form#cancelar").waitFor();
  c.ok((await pc.locator("[data-prueba=pedidos-que-se-caen]").count()) === 0, "Sin pedidos, el diálogo de cancelar queda como antes");
  await pc.screenshot({ path: `${c.CAPTURAS}/63-cancelar-sin-pedidos-1280.png`, fullPage: true });

  for (const p of [cliente, cel, pc]) c.ok(p.errores.length === 0, `Sin errores de JavaScript ${p.errores.join(" | ")}`);
  await navegador.close();
  c.terminar();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
