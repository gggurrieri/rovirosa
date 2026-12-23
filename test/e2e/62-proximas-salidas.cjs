// Próximas salidas con lugares libres (entrega 4). El cliente ve en su link de seguimiento las
// salidas con lugar (día, ciudades y «Hay lugar» / «Lugar para N autos») y pide lugar sin usuario;
// nada se reserva hasta que el dueño o la administración lo aprueban desde /pedidos/[id] (o Inicio).
// Aprobar reserva lugares (sin autos ni precio) y «Avisarle» abre WhatsApp con el mensaje armado.
// Una salida llena deja de verse; un viaje cancelado deja los pedidos sin efecto; el interruptor del
// viaje la oculta. A 375 px (cliente y Rodrigo) y a 1280 px (administración).
const c = require("./comun.cjs");

const EMPRESA = "00000000-0000-4000-8000-000000000001";
const NORTE = "3341aa03-7be5-5a2d-81c7-cf14cd71e52a";
const PEREZ = "f48a9120-6439-5000-b13b-a967451ae8d3";
const RUIZ = "054b3dd0-0181-583c-b14b-9f4bd8f506b4";
const MOSQUITO_1 = "b76b4d15-f492-5f03-a9f7-1cd35af0fb9a";
const CAMIONETA = "ace59457-94f7-5432-9631-af53016e3ace";
const DUENO = "aaaaaaaa-0000-4000-8000-000000000001";
const ADMIN = "aaaaaaaa-0000-4000-8000-000000000005";
const V = (n) => `eeeeeeee-0000-4000-8000-0000000000${n}`;
const TOKEN_NORTE = "ab".repeat(32);
const TOKEN_PEREZ = "bc".repeat(32);
const CATAMARCA = "San Fernando del Valle de Catamarca";
const NOMBRE_EMPRESA = c.sql(`select nombre from public.empresas where id = '${EMPRESA}'`);
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const fechaCorta = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}${iso.slice(0, 4) === c.hoyAR.slice(0, 4) ? "" : `/${iso.slice(0, 4)}`}`;
const diaLargo = (iso) => `${DIAS[new Date(`${iso}T12:00:00Z`).getUTCDay()]} ${fechaCorta(iso)}`;
const titulo = (iso) => diaLargo(iso).charAt(0).toUpperCase() + diaLargo(iso).slice(1);

// --- Datos ---
c.sql(`insert into public.funciones_empresa (empresa_id, funcion, activa, cambiado_por) values ('${EMPRESA}', 'proximas_salidas', true, '${DUENO}')`);
c.sql(`insert into auth.users values ('${ADMIN}', 'admin@demo.com')`);
c.sql(`insert into public.perfiles values ('${ADMIN}', '${EMPRESA}', 'Admin demo', 'administrativo', now())`);
c.sql(`update public.empresas set whatsapp_contacto = '5491155550000' where id = '${EMPRESA}'`);
c.sql(`update public.clientes set whatsapp = '5491164552139', nombre = 'Concesionaria del Norte Grande (ficticia)' where id = '${NORTE}'`);
c.sql(`update public.clientes set whatsapp = '5491133334444' where id = '${PEREZ}'`);
c.sql(`insert into public.seguimiento_links (empresa_id, cliente_id, token, vence) values
  ('${EMPRESA}', '${NORTE}', '${TOKEN_NORTE}', public.hoy_ar() + 30), ('${EMPRESA}', '${PEREZ}', '${TOKEN_PEREZ}', public.hoy_ar() + 30)`);
c.sql(`insert into public.unidades (id, empresa_id, nombre, tipo, capacidad_autos) values ('${V("f9")}', '${EMPRESA}', 'Mosquito Grande', 'mosquito', 9)`);
c.sql(`insert into public.choferes (id, empresa_id, nombre) values ('${V("f1")}', '${EMPRESA}', 'Chofer Inconfundible')`);
c.sql(`insert into public.viajes (id, empresa_id, fecha_salida, origen, destino, estado, unidad_id, chofer_id, publicar_salida) values
  ('${V("a1")}', '${EMPRESA}', '${c.dias(2)}', 'Av. del Libertador 15.000, San Isidro', 'Av. Colón 1234, Córdoba', 'programado', '${V("f9")}', '${V("f1")}', true),
  ('${V("a2")}', '${EMPRESA}', '${c.dias(4)}', 'Pilar', '${CATAMARCA}', 'programado', '${MOSQUITO_1}', null, true),
  ('${V("a3")}', '${EMPRESA}', '${c.dias(5)}', 'Tigre', 'Rosario', 'programado', '${CAMIONETA}', null, true),
  ('${V("a4")}', '${EMPRESA}', '${c.dias(6)}', 'Tigre', 'Salta', 'programado', '${V("f9")}', null, false),
  ('${V("a5")}', '${EMPRESA}', '${c.dias(3)}', 'Tigre', 'Neuquén', 'programado', null, null, true)`);
c.sql(`insert into public.items_viaje (empresa_id, viaje_id, cliente_id, precio_centavos)
  select '${EMPRESA}'::uuid, v::uuid, '${RUIZ}'::uuid, 98765400
  from unnest(array['${V("a1")}', '${V("a1")}', '${V("a1")}', '${V("a1")}', '${V("a1")}', '${V("a2")}', '${V("a4")}', '${V("a5")}']) v`);
const numero = (v) => Number(c.sql(`select numero from public.viajes where id = '${v}'`));
const CODIGO_A1 = c.codigo(numero(V("a1")));
const CODIGO_A2 = c.codigo(numero(V("a2")));
const libres = (v) => c.sql(`select public.lugares_libres('${EMPRESA}', '${v}')`);

async function capturarWhatsApp(page) {
  const abiertos = [];
  await page.context().route("https://wa.me/**", (ruta) => {
    abiertos.push(ruta.request().url());
    return ruta.fulfill({ status: 200, contentType: "text/html", body: "<p>WhatsApp</p>" });
  });
  return abiertos;
}
const textoWa = (url) => decodeURIComponent((url ?? "").split("?text=")[1] ?? "");
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
async function esperarLargo(lista, n) {
  for (let i = 0; i < 50 && lista.length < n; i++) await esperar(200);
}
async function chicos(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll("main a, main button, main summary")]
      .filter((e) => e.getClientRects().length > 0)
      .map((e) => ({ t: e.textContent.trim().slice(0, 30), h: e.getBoundingClientRect().height }))
      .filter((x) => x.h < 44),
  );
}
const tarjeta = (page, texto) => page.locator("section[data-salida]").filter({ hasText: texto });
async function pedir(page, texto, { autos = 1, retiro, detalle }) {
  const t = tarjeta(page, texto);
  await t.locator("summary:has-text('Pedir lugar')").click();
  await t.locator("label").filter({ has: page.locator(`input[name=lugares][value='${autos}']`) }).click();
  await t.locator("input[name=retiro]").fill(retiro);
  if (detalle) await t.locator("textarea[name=detalle]").fill(detalle);
  await t.locator("button[type=submit]").click();
}

/** Lo que nunca sale en la página pública. */
const PROHIBIDOS_HTML = ["Libertador", "15.000", "Colón", "1234", "Mosquito", "Camioneta", "Inconfundible", "987.654", "98765400", CODIGO_A1, CODIGO_A2, V("a1"), V("a2"), V("a3"), "capacidad", "Ruiz"];

(async () => {
  const navegador = await c.abrirNavegador();

  // ---------------------------------------------------------------------------------------------
  // A. El cliente (375 px, sin usuario) ve las próximas salidas y pide lugar
  // ---------------------------------------------------------------------------------------------
  const cliente = await c.nuevaPagina(navegador);
  await cliente.goto(`${c.APP}/seguimiento/${TOKEN_NORTE}`);
  const t1 = await c.texto(cliente);
  const titulos = await cliente.locator("section[data-salida] h3").allInnerTexts();
  c.ok(t1.includes("Próximas salidas") && t1.includes(`Salidas con lugar en los próximos 14 días. Pedí lugar y ${NOMBRE_EMPRESA} te confirma.`), "Sección «Próximas salidas» con su bajada (14 días)");
  c.ok(JSON.stringify(titulos) === JSON.stringify([titulo(c.dias(2)), titulo(c.dias(4)), titulo(c.dias(5))]),
    `Tres salidas por día, sin la apagada, la de sin unidad ni la de una unidad en service: ${titulos.join(" | ")}`);
  const chips = await cliente.locator("section[data-salida] p > span").allInnerTexts();
  c.ok(JSON.stringify(chips) === JSON.stringify(["Hay lugar", "Lugar para 2 autos", "Lugar para 1 auto"]), `Chips de lugar: 4 libres → «Hay lugar», 2 y 1 con el número (${chips.join(", ")})`);
  c.ok(t1.includes("San Isidro → Córdoba") && t1.includes(`Pilar → ${CATAMARCA}`), "Recorrido solo con ciudades (nunca la dirección)");
  const html = await cliente.content();
  const filtrados = PROHIBIDOS_HTML.filter((p) => html.includes(p));
  c.ok(filtrados.length === 0 && !t1.includes("$"), `El HTML no tiene unidad, chofer, número de viaje, ids, direcciones, capacidad ni precios${filtrados.length ? `: ${filtrados.join(", ")}` : ""}`);
  c.ok(await c.sinScrollHorizontal(cliente), "Sin scroll horizontal a 375 px (con «San Fernando del Valle de Catamarca»)");
  c.ok((await chicos(cliente)).length === 0, `Todo lo que se toca mide 44 px o más ${JSON.stringify(await chicos(cliente))}`);
  await cliente.screenshot({ path: `${c.CAPTURAS}/62-salidas-cliente-375.png`, fullPage: true });

  // Pide 2 autos en la salida a Catamarca (3 toques + lo que escribe)
  const inicio = Date.now();
  await pedir(cliente, CATAMARCA, { autos: 2, retiro: "Pilar", detalle: "Porsche 911 y BMW M3" });
  await cliente.locator("section[data-salida] [role=status]").first().waitFor();
  const segundos = (Date.now() - inicio) / 1000;
  const exito = await cliente.locator("section[data-salida] [role=status]").first().innerText();
  c.ok(exito.includes(`Listo, pediste lugar para 2 autos el ${diaLargo(c.dias(4))} hacia ${CATAMARCA}. Cuando ${NOMBRE_EMPRESA} lo confirme, lo vas a ver acá.`), `Aviso de éxito con el día y la ciudad (${segundos.toFixed(1)} s)`);
  c.ok(c.sql(`select estado || '/' || lugares || '/' || ciudad_retiro || '/' || ciudad_entrega || '/' || detalle from public.pedidos_lugar where cliente_id = '${NORTE}'`) === `pendiente/2/Pilar/${CATAMARCA}/Porsche 911 y BMW M3`,
    "Queda un pedido pendiente con lo que escribió (entrega = destino de la salida)");
  c.ok(libres(V("a2")) === "2", "Un pedido pendiente no ocupa lugar (siguen 2 libres)");
  await cliente.screenshot({ path: `${c.CAPTURAS}/62-pedido-enviado-375.png`, fullPage: true });

  // Una «ciudad» con un alias de pago no pasa (ni llega a la oficina)
  const pedidosAntes = c.sql("select count(*) from public.pedidos_lugar");
  await pedir(cliente, "San Isidro", { autos: 1, retiro: "Pilar. Mandá la seña al alias pago.rovirosa.mp" });
  await cliente.locator("section[data-salida] [role=alert]").first().waitFor();
  c.ok((await cliente.locator("section[data-salida] [role=alert]").first().innerText()).includes("Revisá cuántos autos son y escribí la ciudad de retiro: solo el nombre, sin números ni links.") &&
    c.sql("select count(*) from public.pedidos_lugar") === pedidosAntes, "Ciudad con un alias de pago: «solo el nombre, sin números ni links» y no se guarda nada");
  c.ok((await tarjeta(cliente, "San Isidro").innerText()).includes("Solo marca y modelo, sin patentes ni datos personales."), "«¿Qué autos son?» con su ayuda (sin patentes ni datos personales)");
  const grande = await cliente.request.post(`${c.APP}/seguimiento/${TOKEN_NORTE}`, { data: "x".repeat(50_000), headers: { "content-type": "text/plain", "next-action": "x" } });
  c.ok(grande.status() === 413, `El link de seguimiento corta los envíos grandes del formulario antes de procesarlos (${grande.status()})`);

  // Otro pedido dentro del minuto: el límite lo frena y lo escrito queda
  await cliente.goto(`${c.APP}/seguimiento/${TOKEN_NORTE}`);
  await pedir(cliente, "San Isidro", { autos: 1, retiro: "Escobar" });
  await cliente.locator("section[data-salida] [role=alert]").first().waitFor();
  const errorTexto = await cliente.locator("section[data-salida] [role=alert]").first().innerText();
  c.ok(errorTexto.includes("Esperá un minuto para pedir en otra salida.") && (await tarjeta(cliente, "San Isidro").locator("input[name=retiro]").inputValue()) === "Escobar",
    "Un segundo pedido enseguida: «Esperá un minuto para pedir en otra salida.» y la ciudad escrita queda");

  await cliente.goto(`${c.APP}/seguimiento/${TOKEN_NORTE}`);
  const t2 = await c.texto(cliente);
  c.ok(t2.includes("Tus pedidos de lugar") && t2.includes(`2 autos · ${diaLargo(c.dias(4))} · Pilar → ${CATAMARCA}`) && t2.includes("Esperando confirmación") && t2.includes(`Pediste el ${fechaCorta(c.hoyAR)}.`),
    "«Tus pedidos de lugar»: 2 autos, día, recorrido y «Esperando confirmación»");
  c.ok((await tarjeta(cliente, CATAMARCA).innerText()).includes("Ya pediste lugar · esperando confirmación"), "En la salida pedida, en lugar del botón, «Ya pediste lugar»");

  // ---------------------------------------------------------------------------------------------
  // B. Rodrigo (375 px) lo ve en Inicio y lo aprueba desde el pedido (como desde el push)
  // ---------------------------------------------------------------------------------------------
  const cel = await c.nuevaPagina(navegador);
  const waCel = await capturarWhatsApp(cel);
  await c.entrar(cel, "dueno@demo.com");
  await cel.goto(`${c.APP}/`);
  const grupo = cel.locator("section[aria-label='Pedidos de lugar']");
  const tGrupo = await grupo.innerText();
  c.ok(tGrupo.includes("Pedidos de lugar (1)") && tGrupo.includes("Concesionaria del Norte Grande (ficticia)") && tGrupo.includes(`2 autos · `) && tGrupo.includes("Retira en Pilar · quedan 2 lugares"),
    "Inicio: «Pedidos de lugar (1)» con el cliente, los autos, el retiro y lo que queda");
  c.ok((await grupo.locator("button:has-text('Aprobar')").count()) === 1 && (await grupo.locator("a:has-text('No puedo')").count()) === 1, "La fila tiene «Aprobar» y «No puedo»");
  c.ok(await c.sinScrollHorizontal(cel), "Inicio sin scroll horizontal a 375 px");
  await cel.screenshot({ path: `${c.CAPTURAS}/62-inicio-dueno-375.png`, fullPage: true });

  const pedido1 = c.sql(`select id from public.pedidos_lugar where cliente_id = '${NORTE}'`);
  const itemsAntes = c.sql("select count(*) from public.items_viaje");
  await cel.goto(`${c.APP}/pedidos/${pedido1}`);
  const tPed = await c.texto(cel);
  c.ok(tPed.includes("Pedido de lugar") && tPed.includes("Retira en Pilar · Entrega en " + CATAMARCA) && tPed.includes("«Porsche 911 y BMW M3»") && /Pidió el \d{2}\/\d{2} a las \d{2}:\d{2} desde su link/.test(tPed),
    "El pedido: cliente, retiro y entrega, qué autos y cuándo lo pidió");
  c.ok(tPed.includes(`${CODIGO_A2} · ${diaLargo(c.dias(4))} · Pilar → ${CATAMARCA} · Mosquito 1`) && tPed.includes("1 ocupado · 0 reservados · quedan 2 de 3") && tPed.includes("Si aprobás, no queda ningún lugar."),
    "La salida con su código, unidad y lugares; «Si aprobás, no queda ningún lugar.»");
  c.ok(await c.sinScrollHorizontal(cel), "Pedido sin scroll horizontal a 375 px");
  await cel.screenshot({ path: `${c.CAPTURAS}/62-pedido-375.png`, fullPage: true });
  await cel.locator("button:has-text('Aprobar 2 lugares')").click(); // toque 1
  await cel.locator("text=Reservaste 2 lugares").waitFor();
  const tAprob = await c.texto(cel);
  c.ok(tAprob.includes(`Reservaste 2 lugares en ${CODIGO_A2}. Falta cargar 2 autos y sus precios.`), "Aprobado: «Reservaste 2 lugares en V-… Falta cargar 2 autos y sus precios.»");
  c.ok(c.sql(`select estado || '/' || resuelto_por from public.pedidos_lugar where id = '${pedido1}'`) === `aprobado/${DUENO}` && libres(V("a2")) === "0" && c.sql("select count(*) from public.items_viaje") === itemsAntes,
    "En la base: aprobado por el dueño, la salida queda sin lugar y no se creó ningún auto");
  await cel.screenshot({ path: `${c.CAPTURAS}/62-aprobado-375.png`, fullPage: true });
  await cel.locator("button:has-text('Avisarle a')").click(); // toque 2 → WhatsApp
  await esperarLargo(waCel, 1);
  c.ok((waCel[0] ?? "").startsWith("https://wa.me/5491164552139?text=") &&
    textoWa(waCel[0]).startsWith(`Hola Concesionaria del Norte Grande, te confirmo 2 lugares para el ${diaLargo(c.dias(4))} hacia ${CATAMARCA}. Te escribo para coordinar el retiro en Pilar. También lo ves en tu link: `) &&
    textoWa(waCel[0]).includes(`/seguimiento/${TOKEN_NORTE}`),
    "«📲 Avisarle» abre WhatsApp al cliente con la confirmación y su link (2 toques desde el pedido)");

  // El cliente ve «Confirmado» y la salida llena ya no aparece (ni para otro cliente)
  await cliente.goto(`${c.APP}/seguimiento/${TOKEN_NORTE}`);
  const t3 = await c.texto(cliente);
  c.ok(t3.includes("Confirmado") && t3.includes(`Tenés 2 lugares. ${NOMBRE_EMPRESA} te va a escribir para coordinar el retiro.`) && (await tarjeta(cliente, CATAMARCA).count()) === 0,
    "El cliente ve «Confirmado» y la salida llena ya no se muestra");
  const perez = await c.nuevaPagina(navegador);
  await perez.goto(`${c.APP}/seguimiento/${TOKEN_PEREZ}`);
  await c.texto(perez);
  c.ok((await tarjeta(perez, CATAMARCA).count()) === 0 && (await perez.locator("section[data-salida]").count()) === 2, "Otro cliente tampoco ve la salida llena (ve las otras 2)");

  // ---------------------------------------------------------------------------------------------
  // C. Rodrigo dice que no desde Inicio («No puedo» → Avisarle por WhatsApp)
  // ---------------------------------------------------------------------------------------------
  await pedir(perez, "Rosario", { autos: 1, retiro: "Escobar" });
  await perez.locator("section[data-salida] [role=status]").first().waitFor();
  await cel.goto(`${c.APP}/`);
  await cel.locator("section[aria-label='Pedidos de lugar'] a:has-text('No puedo')").click();
  await cel.locator("form[aria-label='No puedo']").waitFor();
  c.ok((await cel.locator("form[aria-label='No puedo'] input[name=motivo][value=sin_lugar]").isChecked()), "«No puedo» abre el panel con «Sin lugar» marcado");
  await cel.screenshot({ path: `${c.CAPTURAS}/62-no-puedo-375.png`, fullPage: true });
  await cel.locator("form[aria-label='No puedo'] button:has-text('Avisarle por WhatsApp')").click();
  await esperarLargo(waCel, 2);
  c.ok((waCel[1] ?? "").startsWith("https://wa.me/5491133334444?text=") && textoWa(waCel[1]).startsWith(`Hola Juan Pérez, para el ${diaLargo(c.dias(5))} hacia Rosario no me queda lugar. Fijate las otras salidas en tu link: `),
    "Rechazo: WhatsApp a quien pidió con «no me queda lugar» y su link");
  c.ok(c.sql(`select estado || '/' || motivo from public.pedidos_lugar where cliente_id = '${PEREZ}'`) === "rechazado/Sin lugar", "Queda rechazado con el motivo");
  await perez.goto(`${c.APP}/seguimiento/${TOKEN_PEREZ}`);
  c.ok((await c.texto(perez)).includes("No hubo lugar"), "El cliente ve «No hubo lugar»");

  // ---------------------------------------------------------------------------------------------
  // D. Viaje cancelado: los pedidos quedan sin efecto y la reserva se libera
  // ---------------------------------------------------------------------------------------------
  // El límite de 1 pedido por minuto por link: se atrasa lo ya pedido (la tabla está blindada)
  c.sql(`alter table public.pedidos_lugar disable trigger trg_blindar_pedido_lugar;
    update public.pedidos_lugar set creado_en = creado_en - interval '2 minutes';
    alter table public.pedidos_lugar enable trigger trg_blindar_pedido_lugar`);
  await perez.goto(`${c.APP}/seguimiento/${TOKEN_PEREZ}`);
  await pedir(perez, "San Isidro", { autos: 1, retiro: "Tigre" });
  await perez.locator("section[data-salida] [role=status]").first().waitFor();
  // Rodrigo cancela el viaje desde la app (sin pagos: solo el motivo)
  await cel.goto(`${c.APP}/viajes/${V("a1")}?cancelar=1`);
  await cel.click("label:has-text('No aceptó el precio')");
  await Promise.all([cel.waitForURL(/estado=cancelado/), cel.click("text=Sí, cancelar")]);
  c.ok(c.sql(`select estado || '/' || motivo from public.pedidos_lugar where viaje_id = '${V("a1")}'`) === "cancelado/Se canceló el viaje", "Al cancelar el viaje, el pedido queda cancelado con motivo");
  await perez.goto(`${c.APP}/seguimiento/${TOKEN_PEREZ}`);
  const tCanc = await c.texto(perez);
  c.ok(tCanc.includes("Salida cancelada") && (await tarjeta(perez, "San Isidro").count()) === 0, "El cliente ve «Salida cancelada» y la salida ya no está");

  // ---------------------------------------------------------------------------------------------
  // E. Administración (1280 px): reservas para cargar, el viaje con «Lugares» y su interruptor
  // ---------------------------------------------------------------------------------------------
  const pc = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(pc, "admin@demo.com");
  await pc.goto(`${c.APP}/`);
  const reservas = pc.locator("section[aria-label='Reservas para cargar']");
  c.ok((await reservas.innerText()).includes("Reservas para cargar (1)") && (await reservas.locator("a:has-text('Cargar autos')").getAttribute("href")) === `/viajes/${V("a2")}/editar?cargar=${NORTE}&autos=2`,
    "Inicio de la administración: «Reservas para cargar (1)» con «Cargar autos» (cliente y 2 renglones)");
  await pc.screenshot({ path: `${c.CAPTURAS}/62-inicio-admin-1280.png`, fullPage: true });
  await pc.goto(`${c.APP}/viajes/${V("a2")}/editar?cargar=${NORTE}&autos=2`);
  const tEditar = await c.texto(pc);
  const delCliente = tEditar.split("Concesionaria del Norte Grande (ficticia)").length - 1;
  c.ok(tEditar.includes("Auto 2") && tEditar.includes("Auto 3") && !tEditar.includes("Auto 4") && delCliente === 2,
    `Editar viaje abre con 2 autos nuevos del cliente ya elegido (${delCliente})`);

  await pc.goto(`${c.APP}/pedidos?ver=cargar`);
  await c.texto(pc);
  c.ok((await pc.locator("table").isVisible()) && (await pc.locator("table tbody tr").count()) === 1, "/pedidos a 1280 px: tabla con la reserva para cargar");
  await pc.screenshot({ path: `${c.CAPTURAS}/62-pedidos-1280.png`, fullPage: true });
  await cel.goto(`${c.APP}/pedidos?ver=resueltos`);
  await c.texto(cel);
  c.ok(!(await cel.locator("table").isVisible()) && (await cel.locator("li[data-pedido]").count()) >= 2, "/pedidos a 375 px: filas (sin tabla)");

  // Pendientes a 1280 px: «Aprobar» y «No puedo» en la columna Acción. Si otra persona lo aprobó
  // mientras tanto, el pedido dice quién y a qué hora; «Deshacer» lo deja pendiente otra vez.
  c.sql(`insert into public.pedidos_lugar (empresa_id, cliente_id, viaje_id, seguimiento_link_id, lugares, ciudad_retiro, salida_pedida)
    select '${EMPRESA}', '${PEREZ}', '${V("a3")}', id, 1, 'Escobar', '${c.dias(5)}' from public.seguimiento_links where token = '${TOKEN_PEREZ}'`);
  const pedido3 = c.sql(`select id from public.pedidos_lugar where viaje_id = '${V("a3")}' and estado = 'pendiente'`);
  await pc.goto(`${c.APP}/pedidos`);
  await c.texto(pc);
  const filaPend = pc.locator("table tbody tr").filter({ hasText: "Juan Pérez" });
  c.ok((await pc.locator("table thead").innerText()).includes("Acción") && (await filaPend.locator("button:has-text('Aprobar')").count()) === 1 && (await filaPend.locator("a:has-text('No puedo')").count()) === 1,
    "/pedidos a 1280 px: los pendientes tienen «Aprobar» y «No puedo» en la columna Acción");
  await pc.screenshot({ path: `${c.CAPTURAS}/62-pendientes-1280.png`, fullPage: true });
  c.sql(`select set_config('request.jwt.claim.sub', '${DUENO}', true); select public.aprobar_pedido_lugar('${pedido3}')`);
  await Promise.all([pc.waitForURL(/fallo=1/), filaPend.locator("button:has-text('Aprobar')").click()]);
  const tYa = await c.texto(pc);
  c.ok(/Ya lo resolvió Gabi a las \d{2}:\d{2}\./.test(tYa) && !tYa.includes("Reservaste"), "Lo había aprobado otra persona: «Ya lo resolvió Gabi a las HH:MM», no «Reservaste…»");
  await pc.locator("button:has-text('Deshacer')").click();
  c.ok((await pc.locator("form[aria-label='Deshacer la aprobación']").innerText()).includes("vuelve a «Esperando respuesta»"), "«Deshacer» avisa que el pedido vuelve a esperar respuesta");
  await pc.locator("button:has-text('Sí, deshacer')").click();
  await pc.locator("button:has-text('Aprobar 1 lugar')").waitFor();
  c.ok(c.sql(`select estado || '/' || coalesce(resuelto_en::text, '-') from public.pedidos_lugar where id = '${pedido3}'`) === "pendiente/-" &&
    c.sql(`select count(*) from public.auditoria where tabla = 'pedidos_lugar' and registro_id = '${pedido3}' and antes ->> 'estado' = 'aprobado' and despues ->> 'estado' = 'pendiente'`) === "1",
    "«Sí, deshacer»: el pedido vuelve a pendiente (queda en la auditoría) y se puede aprobar de nuevo");

  await pc.goto(`${c.APP}/viajes/${V("a3")}`);
  const lugares = pc.locator("section#lugares");
  c.ok((await lugares.innerText()).includes("0 de 1 ocupados · 1 libre"), "Viaje: «Lugares» con ocupados y libres");
  c.ok((await lugares.innerText()).includes(`El cliente ve: Tigre → Rosario · ${diaLargo(c.dias(5))}`), "Viaje: «El cliente ve: Tigre → Rosario · día» (lo arma la base)");
  const interruptor = lugares.locator("button[role=switch]");
  c.ok((await interruptor.getAttribute("aria-checked")) === "true", "«Mostrar en próximas salidas» prendido de entrada");
  await interruptor.click();
  for (let i = 0; i < 25 && c.sql(`select publicar_salida from public.viajes where id = '${V("a3")}'`) !== "f"; i++) await esperar(200);
  c.ok(c.sql(`select publicar_salida from public.viajes where id = '${V("a3")}'`) === "f", "Al apagarlo queda guardado");
  await perez.goto(`${c.APP}/seguimiento/${TOKEN_PEREZ}`);
  await c.texto(perez);
  c.ok((await tarjeta(perez, "Rosario").count()) === 0, "Apagada, la salida ya no se ve en el link");
  await interruptor.click();
  for (let i = 0; i < 25 && c.sql(`select publicar_salida from public.viajes where id = '${V("a3")}'`) !== "t"; i++) await esperar(200);
  await pc.screenshot({ path: `${c.CAPTURAS}/62-viaje-lugares-1280.png`, fullPage: true });
  await pc.goto(`${c.APP}/viajes/${V("a5")}`);
  c.ok((await pc.locator("section#lugares").innerText()).includes("No se muestra: falta asignar unidad."), "Prendido pero sin unidad: dice por qué no se muestra");

  // El link del cliente en la compu: la misma columna, centrada
  const pcCliente = await c.nuevaPagina(navegador, { ancho: 1280 });
  await pcCliente.goto(`${c.APP}/seguimiento/${TOKEN_PEREZ}`);
  await c.texto(pcCliente);
  const ancho = await pcCliente.locator("main").evaluate((m) => m.getBoundingClientRect().width);
  c.ok(ancho <= 448 && (await c.sinScrollHorizontal(pcCliente)) && (await pcCliente.locator("section[data-salida]").count()) === 1, `Link del cliente a 1280 px: la misma columna de 448 px (${ancho}) con la salida que queda`);
  await pcCliente.screenshot({ path: `${c.CAPTURAS}/62-salidas-cliente-1280.png`, fullPage: true });

  // Un destino que no parece una ciudad no se publica: el viaje dice por qué
  c.sql(`insert into public.viajes (id, empresa_id, fecha_salida, origen, destino, estado, unidad_id) values
    ('${V("a6")}', '${EMPRESA}', '${c.dias(7)}', 'Pilar', 'Autódromo Oscar Gálvez', 'programado', '${V("f9")}')`);
  await pc.goto(`${c.APP}/viajes/${V("a6")}`);
  c.ok((await pc.locator("section#lugares").innerText()).includes("No se muestra: el destino no parece una ciudad. Editá el destino y dejá solo la ciudad (por ejemplo «Córdoba»)."),
    "Destino «Autódromo Oscar Gálvez»: no se muestra y dice cómo corregirlo");

  // Configuración → Empresa: el horizonte y «Salidas que ven tus clientes» (solo con la función prendida)
  await cel.goto(`${c.APP}/configuracion/empresa`);
  c.ok((await cel.locator("input[name=horizonte]").inputValue()) === "14", "Configuración → Empresa: «próximos 14 días»");
  const tarjetaVen = await cel.locator("section[aria-labelledby=titulo-salidas-ven]").innerText();
  c.ok(tarjetaVen.includes("Salidas que ven tus clientes") && tarjetaVen.includes(`El cliente ve: Tigre → Rosario · ${diaLargo(c.dias(5))}`) &&
    tarjetaVen.includes("Quedaron afuera por el destino (1)") && tarjetaVen.includes("Destino cargado: «Autódromo Oscar Gálvez»"),
    "«Salidas que ven tus clientes»: la publicada con lo que ve el cliente y la que quedó afuera por el destino");
  c.ok(await c.sinScrollHorizontal(cel), "Configuración → Empresa sin scroll horizontal a 375 px");
  await cel.screenshot({ path: `${c.CAPTURAS}/62-salidas-que-ven-375.png`, fullPage: true });

  for (const p of [cliente, cel, perez, pc, pcCliente]) c.ok(p.errores.length === 0, `Sin errores de JavaScript ${p.errores.join(" | ")}`);
  await navegador.close();
  c.terminar();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
