// Constancia al cliente por WhatsApp y mail (entrega 2): desde el ✅ de la entrega, desde la
// sección Constancias del viaje y desde el aviso de Inicio. El botón abre WhatsApp o el mail en el
// mismo toque y el envío se anota en la base. Cliente sin datos: se cargan ahí mismo. El link del
// chofer no muestra nada de esto. A 375 px (Rodrigo) y a 1280 px (administración).
const c = require("./comun.cjs");

const EMPRESA = "00000000-0000-4000-8000-000000000001";
const V12 = c.sql(`select id from public.viajes where empresa_id = '${EMPRESA}' and numero = 12`);
const V11 = c.sql(`select id from public.viajes where empresa_id = '${EMPRESA}' and numero = 11`);
const RUIZ = "054b3dd0-0181-583c-b14b-9f4bd8f506b4";
const RALLY = "f1a377fc-d2cf-5531-8ea6-49e21d8fefe5";
const JUAN = "f48a9120-6439-5000-b13b-a967451ae8d3";
const VJ = "eeeeeeee-0000-4000-8000-000000000001"; // viaje de Juan Pérez, que entrega el chofer
const TOKEN_CHOFER = "ab".repeat(32);
const NOMBRE_EMPRESA = c.sql(`select nombre from public.empresas where id = '${EMPRESA}'`);

// Autos del #12 con chasis (sin eso no se entregan); sin fotos obligatorias (se prueban en 34-fotos).
c.sql(`update public.vehiculos set vin = upper(left(md5(id::text), 17)) where dominio is null and vin is null
  and id in (select vehiculo_id from public.items_viaje where viaje_id = '${V12}')`);
c.sql(`update public.empresas set fotos_obligatorias = false where id = '${EMPRESA}'`);
// Ruiz con WhatsApp y mail; Rally sin ningún dato; Juan con WhatsApp (del seed) y mail
c.sql(`update public.clientes set whatsapp = '5491155550001', email = 'compras@ruiz-ficticia.com' where id = '${RUIZ}'`);
c.sql(`update public.clientes set whatsapp = null, email = null where id = '${RALLY}'`);
c.sql(`update public.clientes set email = 'juan@ficticio.com.ar' where id = '${JUAN}'`);
// Un viaje en curso con un auto de Juan y su link del chofer
c.sql(`insert into public.viajes (id, empresa_id, fecha_salida, origen, destino, estado) values ('${VJ}', '${EMPRESA}', public.hoy_ar(), 'Buenos Aires', 'Mendoza', 'en_viaje')`);
c.sql(`insert into public.vehiculos (id, empresa_id, cliente_id, marca, modelo, vin) values ('eeeeeeee-0000-4000-8000-000000000021', '${EMPRESA}', '${JUAN}', 'Porsche', '911', 'CHASISJUAN1')`);
c.sql(`insert into public.items_viaje (id, empresa_id, viaje_id, cliente_id, vehiculo_id, precio_centavos)
  values ('eeeeeeee-0000-4000-8000-000000000011', '${EMPRESA}', '${VJ}', '${JUAN}', 'eeeeeeee-0000-4000-8000-000000000021', 100000000)`);
c.sql(`insert into public.links_entrega (empresa_id, viaje_id, token, vence) values ('${EMPRESA}', '${VJ}', '${TOKEN_CHOFER}', public.hoy_ar() + 3)`);
const CODIGO_VJ = c.codigo(Number(c.sql(`select numero from public.viajes where id = '${VJ}'`)));

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
/** Espera a que una consulta dé lo esperado (el envío se anota en paralelo con abrir WhatsApp). */
async function esperarSql(consulta, valor, ms = 8000) {
  const fin = Date.now() + ms;
  let v = c.sql(consulta);
  while (v !== valor && Date.now() < fin) {
    await esperar(200);
    v = c.sql(consulta);
  }
  return v;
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

/**
 * En la prueba no se sale a WhatsApp ni a la app de mail: se anota a dónde iba cada toque y se frena
 * la navegación (el clic sigue llegando a la app, que anota el envío).
 */
async function interceptar(page) {
  await page.addInitScript(() => {
    window.__abiertos = [];
    document.addEventListener(
      "click",
      (e) => {
        const a = e.target instanceof Element ? e.target.closest("a[data-mandar]") : null;
        if (a) {
          window.__abiertos.push(a.getAttribute("href"));
          e.preventDefault();
        }
      },
      true,
    );
  });
}
const abiertos = (page) => page.evaluate(() => window.__abiertos);

/** mailto: → { para, asunto, cuerpo, crudo }. */
function leerMailto(href) {
  const [para, qs] = href.slice("mailto:".length).split("?");
  const p = Object.fromEntries(qs.split("&").map((x) => x.split("=")).map(([k, v]) => [k, decodeURIComponent(v)]));
  return { para: decodeURIComponent(para), asunto: p.subject, cuerpo: p.body, crudo: href };
}

async function entregar(page, grupo, nombre, dni) {
  await grupo.locator("button:has-text('Entregar con firma')").click();
  await grupo.locator("input[autocapitalize=words]").fill(nombre);
  await grupo.locator("input[inputmode=numeric]").fill(dni);
  await firmar(page, grupo);
  await c.deslizar(page, "Guardar entrega", grupo);
}

(async () => {
  const navegador = await c.abrirNavegador();

  // ---------------------------------------------------------------------------------------------
  // A. Rodrigo entrega con la Amarok (375 px): del ✅ a WhatsApp en un toque
  // ---------------------------------------------------------------------------------------------
  const cel = await c.nuevaPagina(navegador);
  await interceptar(cel);
  await c.entrar(cel, "dueno@demo.com");
  await cel.goto(`${c.APP}/viajes/${V12}/entregar`);
  await c.texto(cel);
  const inicioA = Date.now();
  await entregar(cel, cel.locator("section[aria-label='Entrega a Colección Ruiz (ficticia)']"), "Ana Gómez", "27888999");
  const hechoRuiz = cel.locator("[role=status]:has-text('Colección Ruiz')");
  await hechoRuiz.waitFor();
  const coRuiz = c.sql(`select id || '|' || numero || '|' || token from public.constancias where viaje_id = '${V12}' and cliente_id = '${RUIZ}'`).split("|");
  const waRuiz = hechoRuiz.locator("a[data-mandar=whatsapp]");
  const mailRuiz = hechoRuiz.locator("a[data-mandar=mail]");
  const tRuiz = (await hechoRuiz.innerText()).replace(/\s+/g, " ");
  c.ok(tRuiz.includes(`Entregado a Colección Ruiz (ficticia). Constancia N° ${coRuiz[1]}.`) && tRuiz.includes("Mandásela al cliente:"), "El ✅ de la entrega ofrece mandársela al cliente");
  c.ok((await waRuiz.innerText()).includes("Mandar por WhatsApp") && tRuiz.includes("a 5491155550001") && (await mailRuiz.innerText()).includes("Mandar por mail") && tRuiz.includes("a compras@ruiz-ficticia.com"),
    "Botones de WhatsApp y mail, cada uno con a quién va");
  const altoWa = (await waRuiz.boundingBox()).height;
  const altoMail = (await mailRuiz.boundingBox()).height;
  c.ok(altoWa >= 56 && altoMail >= 56, `Los botones del ✅ miden 56 px o más (${altoWa} y ${altoMail})`);
  c.ok((await waRuiz.getAttribute("class")).includes("bg-exito") && (await mailRuiz.getAttribute("class")).includes("border"), "WhatsApp lleno (principal) y mail con borde");
  c.ok((await waRuiz.getAttribute("target")) === "_blank" && (await mailRuiz.getAttribute("target")) === null, "WhatsApp abre en otra pestaña; el mail, sin pestaña en blanco");
  c.ok(await c.sinScrollHorizontal(cel), "El ✅ con los botones, sin scroll horizontal a 375 px");
  await cel.screenshot({ path: `${c.CAPTURAS}/60-exito-375.png`, fullPage: true });

  // WhatsApp: un toque, con el número y el texto de la constancia; queda anotado
  await waRuiz.click();
  const segundosA = ((Date.now() - inicioA) / 1000).toFixed(1);
  const hrefWa = (await abiertos(cel))[0] ?? "";
  const textoWa = decodeURIComponent(hrefWa.split("?text=")[1] ?? "");
  c.ok(hrefWa.startsWith("https://wa.me/5491155550001?text=") && textoWa.startsWith("Hola Colección Ruiz, te escribo de") && textoWa.includes(`/constancia/${coRuiz[2]}`),
    `«Mandar por WhatsApp» abre WhatsApp al cliente con el link de su constancia (entrega + envío: ${segundosA} s de prueba automática)`);
  c.ok((await esperarSql(`select count(*) from public.constancia_envios where constancia_id = '${coRuiz[0]}' and canal = 'whatsapp' and con_destinatario`, "1")) === "1",
    "El envío por WhatsApp queda anotado (con destinatario)");
  await hechoRuiz.locator("text=Mandada por WhatsApp").waitFor();
  c.ok(/Mandada por WhatsApp · \d{2}\/\d{2} \d{2}:\d{2} · Gabi/.test(await hechoRuiz.innerText()), "El ✅ muestra «Mandada por WhatsApp · dd/mm hh:mm · Gabi»");

  // Mail: destinatario, asunto y cuerpo con el link que anda
  await hechoRuiz.locator("a[data-mandar=mail]").click();
  const m = leerMailto((await abiertos(cel))[1] ?? "mailto:?subject=&body=");
  c.ok(m.para === "compras@ruiz-ficticia.com" && m.asunto === `Constancia de entrega N° ${coRuiz[1]} · ${NOMBRE_EMPRESA}`, `El mail va al cliente con el asunto «${m.asunto}»`);
  c.ok(m.cuerpo.startsWith("Hola Colección Ruiz,\r\n\r\nTe escribo de") && m.cuerpo.includes(`/constancia/${coRuiz[2]}`) && m.cuerpo.includes("Podés verla o descargarla en PDF hasta el") && m.cuerpo.endsWith(`Saludos,\r\nGabi\r\n${NOMBRE_EMPRESA}`) && m.crudo.includes("%0D%0A"),
    "El cuerpo del mail: saludo, link, vencimiento y firma, con saltos %0D%0A");
  const pdf = await cel.request.get(`${c.APP}/constancia/${coRuiz[2]}`);
  c.ok(pdf.status() === 200 && pdf.headers()["content-type"] === "application/pdf", "El link del mail abre el PDF de la constancia");
  c.ok((await esperarSql(`select count(*) from public.constancia_envios where constancia_id = '${coRuiz[0]}' and canal = 'mail'`, "1")) === "1", "El envío por mail queda anotado");

  // B. Cliente sin datos: se cargan ahí mismo y aparece el botón (dos clientes, dos bloques)
  await entregar(cel, cel.locator("section[aria-label='Entrega a Equipo Rally Andino (ficticio)']"), "Pedro López", "20111222");
  const hechoRally = cel.locator("[role=status]:has-text('Equipo Rally Andino')");
  await hechoRally.waitFor();
  c.ok((await hechoRally.innerText()).includes("Para mandársela, falta el WhatsApp o el mail de Equipo Rally Andino (ficticio).") && (await hechoRally.locator("a[data-mandar]").count()) === 0,
    "Sin WhatsApp ni mail: lo dice y no hay botones de mandar");
  await hechoRally.locator("button:has-text('Cargar WhatsApp o mail del cliente')").click();
  const form = hechoRally.locator("form[aria-label^='WhatsApp o mail de']");
  await form.locator("input[name=whatsapp]").fill("123");
  await form.locator("button[type=submit]").click();
  c.ok((await form.locator("[role=alert]").innerText()).includes("Revisá el WhatsApp: con característica, por ejemplo 11 5555 1234."), "Un WhatsApp sin característica no se guarda");
  await form.locator("input[name=email]").fill("mal@mail");
  await form.locator("input[name=whatsapp]").fill("11 5555 0002");
  await form.locator("button[type=submit]").click();
  c.ok((await form.locator("[role=alert]").innerText()).includes("Revisá el mail: tiene que ser como nombre@empresa.com."), "Un mail mal escrito no se guarda");
  await form.locator("input[name=email]").fill("");
  await cel.screenshot({ path: `${c.CAPTURAS}/60-cargar-contacto-375.png`, fullPage: true });
  await form.locator("button[type=submit]").click();
  const waRally = hechoRally.locator("a[data-mandar=whatsapp]");
  await waRally.waitFor();
  c.ok((await hechoRally.innerText()).includes("a 5491155550002") && c.sql(`select coalesce(whatsapp, '-') || '/' || coalesce(email, '-') from public.clientes where id = '${RALLY}'`) === "5491155550002/-",
    "Al guardar aparece el botón con el número nuevo, sin salir, y queda en la ficha del cliente");
  await waRally.click();
  const hrefRally = (await abiertos(cel))[2] ?? "";
  c.ok(hrefRally.startsWith("https://wa.me/5491155550002?text=") && decodeURIComponent(hrefRally).includes("Hola Equipo Rally Andino, te escribo de"), "Cada bloque abre el mensaje de su cliente");
  c.ok((await cel.locator("[role=status]:has-text('Constancia N°')").count()) === 2, "Un bloque por constancia (dos clientes, dos bloques)");
  c.ok(await c.sinScrollHorizontal(cel), "Sin scroll horizontal a 375 px con los dos bloques");

  // ---------------------------------------------------------------------------------------------
  // C. El chofer entrega con su link: no ve botones, contactos ni nada para mandar
  // ---------------------------------------------------------------------------------------------
  const chofer = await c.nuevaPagina(navegador);
  await chofer.goto(`${c.APP}/entrega/${TOKEN_CHOFER}`);
  const grupoJuan = chofer.locator("section[aria-label^='Entrega a']").first();
  await grupoJuan.waitFor();
  if ((await grupoJuan.locator("canvas").count()) === 0) await grupoJuan.locator("button:has-text('Entregar con firma')").click();
  await grupoJuan.locator("input[autocapitalize=words]").fill("Juan Pérez");
  await grupoJuan.locator("input[inputmode=numeric]").fill("30123456");
  await firmar(chofer, grupoJuan);
  await c.deslizar(chofer, "Guardar entrega", grupoJuan);
  await chofer.locator("[role=status]:has-text('Constancia N°')").waitFor();
  const tChofer = await chofer.locator("body").innerText();
  c.ok(!/Mandar por|Mandásela|juan@ficticio|5491100000000|Cargar WhatsApp/.test(tChofer) && (await chofer.locator("a[data-mandar]").count()) === 0,
    "El link del chofer no muestra botones de mandar ni el contacto del cliente");
  c.ok(c.sql(`select count(*) from public.constancia_envios e join public.constancias co on co.id = e.constancia_id where co.viaje_id = '${VJ}'`) === "0", "La entrega del chofer no anota ningún envío");
  await chofer.screenshot({ path: `${c.CAPTURAS}/60-chofer-375.png`, fullPage: true });

  // ---------------------------------------------------------------------------------------------
  // D. Inicio: constancias sin mandar (varios viajes → Viajes filtrado; uno → sus constancias)
  // ---------------------------------------------------------------------------------------------
  // Otra constancia sin mandar en el viaje #11 (cargada directo en la base)
  c.sql(`insert into public.constancias (id, empresa_id, viaje_id, cliente_id, receptor_nombre, receptor_dni, firma, fecha, registrado_por, token, token_vence)
    select 'eeeeeeee-0000-4000-8000-0000000000c1', '${EMPRESA}', '${V11}', i.cliente_id, 'Laura Díaz', '28999111', 'data:image/png;base64,' || repeat('A', 300), public.hoy_ar(),
           'aaaaaaaa-0000-4000-8000-000000000001', public.token_nuevo(), public.hoy_ar() + 90
    from public.items_viaje i where i.viaje_id = '${V11}' order by i.id limit 1`);
  c.sql(`insert into public.constancia_items (constancia_id, item_id, empresa_id)
    select 'eeeeeeee-0000-4000-8000-0000000000c1', i.id, '${EMPRESA}' from public.items_viaje i where i.viaje_id = '${V11}' order by i.id limit 1`);
  await cel.goto(`${c.APP}/`);
  await c.texto(cel);
  const aviso = cel.locator("section[aria-label='Constancias sin mandar']");
  c.ok((await aviso.innerText()).includes("2 constancias sin mandar") && (await aviso.locator("a").getAttribute("href")) === "/viajes?falta=constancia",
    "Inicio avisa «2 constancias sin mandar» de dos viajes y lleva a Viajes filtrado");
  await Promise.all([cel.waitForURL(/\/viajes\?falta=constancia$/), aviso.locator("a").click()]);
  const tLista = await c.texto(cel);
  c.ok(tLista.includes("Viajes (2)") && tLista.includes("V-0011") && tLista.includes(CODIGO_VJ) && !tLista.includes("V-0012 ·"), "Viajes muestra solo los dos viajes con constancias sin mandar");
  c.ok(tLista.includes("Constancia sin mandar") || (await cel.locator("input[name=falta][value=constancia]").count()) === 1, "El filtro se ve y se puede sacar");
  await cel.screenshot({ path: `${c.CAPTURAS}/60-viajes-filtrados-375.png`, fullPage: true });

  // La del #11 se anula: queda una sola, y el aviso lleva directo a la constancia del viaje
  c.sql(`update public.constancias set anulada_en = now(), anulada_motivo = 'Prueba' where id = 'eeeeeeee-0000-4000-8000-0000000000c1'`);
  await cel.goto(`${c.APP}/`);
  await c.texto(cel);
  c.ok((await aviso.innerText()).includes("1 constancia sin mandar") && (await aviso.locator("a").getAttribute("href")) === `/viajes/${VJ}#constancias`,
    "Con una sola, «1 constancia sin mandar · Mandar →» lleva a las constancias del viaje");
  await cel.screenshot({ path: `${c.CAPTURAS}/60-inicio-375.png`, fullPage: true });
  await Promise.all([cel.waitForURL(new RegExp(`/viajes/${VJ}#constancias$`)), aviso.locator("a").click()]);
  await c.texto(cel);
  const secJuan = cel.locator("section#constancias");
  c.ok((await secJuan.innerText()).includes("Sin mandar"), "La constancia del chofer figura «Sin mandar»");
  const waJuan = secJuan.locator("a[data-mandar=whatsapp]");
  const altoDetalle = (await waJuan.boundingBox()).height;
  c.ok(altoDetalle >= 48, `En el detalle los botones miden 48 px o más (${altoDetalle})`);
  c.ok(await c.sinScrollHorizontal(cel), "Detalle con la constancia, sin scroll horizontal a 375 px");
  await cel.screenshot({ path: `${c.CAPTURAS}/60-detalle-sin-mandar-375.png`, fullPage: true });
  await waJuan.click();
  const coJuan = c.sql(`select id from public.constancias where viaje_id = '${VJ}'`);
  c.ok((await esperarSql(`select count(*) from public.constancia_envios where constancia_id = '${coJuan}'`, "1")) === "1", "Desde el detalle también se anota el envío");
  await secJuan.locator("text=Mandada por WhatsApp").waitFor();
  await cel.goto(`${c.APP}/`);
  await c.texto(cel);
  c.ok((await cel.locator("section[aria-label='Constancias sin mandar']").count()) === 0, "Después de mandarla, el aviso de Inicio desaparece");

  // ---------------------------------------------------------------------------------------------
  // E. Administración en la computadora (1280 px): estado, copiar el mail, anulada y link vencido
  // ---------------------------------------------------------------------------------------------
  const pc = await c.nuevaPagina(navegador, { ancho: 1280 });
  await interceptar(pc);
  await pc.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: c.APP });
  await c.entrar(pc, "dueno@demo.com");
  await pc.goto(`${c.APP}/viajes/${V12}`);
  await c.texto(pc);
  const sec12 = pc.locator("section#constancias");
  const liRuiz = sec12.locator("li:has-text('Colección Ruiz')");
  const tLiRuiz = (await liRuiz.innerText()).replace(/\s+/g, " ");
  c.ok(/Mandada por (WhatsApp|mail) · \d{2}\/\d{2} \d{2}:\d{2} · Gabi/.test(tLiRuiz) && tLiRuiz.includes("Mandada por WhatsApp") && tLiRuiz.includes("Mandada por mail"),
    "El detalle muestra «Mandada por WhatsApp · …» y «Mandada por mail · …», con quién la mandó");
  const deNuevo = liRuiz.locator("a[data-mandar=whatsapp]");
  c.ok((await deNuevo.innerText()).includes("Mandar de nuevo por WhatsApp") && (await liRuiz.locator("a[data-mandar=mail]").innerText()).includes("Mandar de nuevo por mail") && !(await deNuevo.getAttribute("class")).includes("bg-exito"),
    "Ya mandada: «Mandar de nuevo…», los dos con borde");
  const [bw, bm] = [await deNuevo.boundingBox(), await liRuiz.locator("a[data-mandar=mail]").boundingBox()];
  c.ok(Math.abs(bw.y - bm.y) < 4, "A 1280 px los dos botones van en fila");
  c.ok(await c.sinScrollHorizontal(pc), "Sin scroll horizontal a 1280 px");
  await pc.screenshot({ path: `${c.CAPTURAS}/60-detalle-1280.png`, fullPage: true });

  // Copiar el mail (compu sin app de mail) + «Ya la mandé»
  await pc.goto(`${c.APP}/viajes/${VJ}`);
  await c.texto(pc);
  const secJ = pc.locator("section#constancias");
  await secJ.locator("button:has-text('Copiar el mail para pegarlo')").click();
  await secJ.locator("text=Copiado. Pegalo en tu mail").waitFor();
  const copiado = await pc.evaluate(() => navigator.clipboard.readText());
  c.ok(copiado.startsWith("Para: juan@ficticio.com.ar\nAsunto: Constancia de entrega N°") && copiado.includes("/constancia/"), "«Copiar el mail» copia destinatario, asunto y cuerpo");
  await pc.screenshot({ path: `${c.CAPTURAS}/60-copiar-1280.png`, fullPage: true });
  await secJ.locator("button:has-text('Ya la mandé')").click();
  c.ok((await esperarSql(`select count(*) from public.constancia_envios where constancia_id = '${coJuan}' and canal = 'mail'`, "1")) === "1", "«Ya la mandé» la anota como mandada por mail");
  await pc.reload();
  await c.texto(pc);
  c.ok((await secJ.innerText()).includes("Mandada por mail"), "Después de recargar figura «Mandada por mail»");

  // Anulada: sin botones. Link vencido: solo «Link nuevo para el cliente».
  c.sql(`update public.constancias set anulada_en = now(), anulada_motivo = 'Firmó otra persona' where viaje_id = '${V12}' and cliente_id = '${RALLY}'`);
  c.sql(`update public.constancias set token_vence = public.hoy_ar() - 1 where id = '${coRuiz[0]}'`);
  await pc.goto(`${c.APP}/viajes/${V12}`);
  await c.texto(pc);
  const liAnulada = sec12.locator("li:has-text('Anulada:')");
  c.ok((await liAnulada.count()) === 1 && (await liAnulada.locator("a[data-mandar], button:has-text('Copiar el mail')").count()) === 0 && !(await liAnulada.innerText()).includes("Sin mandar"),
    "Una constancia anulada no muestra botones ni estado");
  const liVencida = sec12.locator("li:has-text('El link para el cliente venció')");
  c.ok((await liVencida.count()) === 1 && (await liVencida.locator("a[data-mandar]").count()) === 0 && (await liVencida.locator("button:has-text('Link nuevo para el cliente')").count()) === 1,
    "Con el link vencido no hay botones de mandar: solo «Link nuevo para el cliente»");
  await pc.screenshot({ path: `${c.CAPTURAS}/60-anulada-vencida-1280.png`, fullPage: true });
  // Con el link nuevo, los botones vuelven
  await liVencida.locator("button:has-text('Link nuevo para el cliente')").click();
  await sec12.locator("li:has-text('Colección Ruiz') a[data-mandar=whatsapp]").waitFor();
  c.ok(c.sql(`select token <> '${coRuiz[2]}' from public.constancias where id = '${coRuiz[0]}'`) === "t", "Con «Link nuevo» los botones vuelven, con el link nuevo");

  // ---------------------------------------------------------------------------------------------
  // F. El link que se abrió ya no es el vigente (otro generó uno nuevo): no se anota y pide recargar
  // ---------------------------------------------------------------------------------------------
  const enviosRuiz = c.sql(`select count(*) from public.constancia_envios where constancia_id = '${coRuiz[0]}'`);
  c.sql(`update public.constancias set token = public.token_nuevo() where id = '${coRuiz[0]}'`);
  const liRuizViejo = sec12.locator("li:has-text('Colección Ruiz')");
  await liRuizViejo.locator("a[data-mandar=whatsapp]").click();
  await liRuizViejo.locator("text=Ese link ya no sirve: recargá la página").waitFor();
  c.ok(c.sql(`select count(*) from public.constancia_envios where constancia_id = '${coRuiz[0]}'`) === enviosRuiz,
    "Si el link que se abrió ya no es el vigente, no se anota y avisa «Ese link ya no sirve: recargá la página»");

  // ---------------------------------------------------------------------------------------------
  // G. Un mail viejo mal cargado (de antes de la regla): hay que corregirlo o borrarlo
  // ---------------------------------------------------------------------------------------------
  c.sql(`alter table public.clientes drop constraint clientes_email_formato;
    update public.clientes set email = 'juan mal@ficticio' where id = '${JUAN}';
    alter table public.clientes add constraint clientes_email_formato check (email is null or (length(email) <= 254
      and email ~ '^[A-Za-z0-9_+''-]+(\\.[A-Za-z0-9_+''-]+)*@([A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?\\.)+[A-Za-z]{2,}$')) not valid`);
  await pc.goto(`${c.APP}/viajes/${VJ}`);
  await c.texto(pc);
  await secJ.locator("text=El mail cargado no parece válido").waitFor();
  await secJ.locator("button:has-text('Corregir')").last().click();
  const formJ = secJ.locator("form[aria-label^='WhatsApp o mail de']");
  c.ok((await formJ.locator("input[name=email]").inputValue()) === "juan mal@ficticio", "El formulario trae el mail cargado, para corregirlo");
  await formJ.locator("input[name=whatsapp]").fill("11 5555 0003");
  await formJ.locator("button:has-text('Guardar')").click();
  await formJ.locator("text=El mail cargado no es válido: corregilo o borralo").waitFor();
  c.ok(c.sql(`select whatsapp from public.clientes where id = '${JUAN}'`) !== "5491155550003", "Con el mail viejo mal cargado sin tocar, avisa «corregilo o borralo» y no guarda");
  await pc.screenshot({ path: `${c.CAPTURAS}/60-mail-viejo-1280.png`, fullPage: true });
  await formJ.locator("input[name=email]").fill("");
  await formJ.locator("button:has-text('Guardar')").click();
  await formJ.waitFor({ state: "detached" });
  c.ok(c.sql(`select coalesce(whatsapp, '-') || '/' || coalesce(email, '-') from public.clientes where id = '${JUAN}'`) === "5491155550003/-",
    "Con el mail borrado se guarda: queda el WhatsApp nuevo y el mail vacío");
  c.ok((await secJ.innerText()).includes("Sin mail cargado"), "Después de borrarlo figura «Sin mail cargado»");

  for (const p of [cel, chofer, pc]) c.ok(p.errores.length === 0, `Sin errores de JavaScript ${p.errores.join(" ")}`);
  await navegador.close();
  c.terminar();
})();
