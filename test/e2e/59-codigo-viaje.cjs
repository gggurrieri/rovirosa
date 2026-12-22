// Código de viaje por empresa (V-0012): buscar por V-0012, v12, #12 y por el número de antes de la
// renumeración (#187 / 187), sin traer viajes de otra empresa; el detalle con «Viaje V-0012» y
// «Antes: #187» (solo si cambió); el código en la lista (celular y computadora) y en el menú
// «Buscar». En el celular (375 px) y en la computadora (1280 px), sin scroll horizontal.
const c = require("./comun.cjs");

const A = "00000000-0000-4000-8000-000000000001";
const V12 = c.sql(`select id from public.viajes where empresa_id = '${A}' and numero = 12`);
const V5 = c.sql(`select id from public.viajes where empresa_id = '${A}' and numero = 5`);
const V1 = c.sql(`select id from public.viajes where empresa_id = '${A}' and numero = 1`);
// Como quedó en producción después de renumerar: el viaje 12 antes era el #187 y el #12 de antes
// hoy es el V-0005. La base no deja cambiar estos números: se cargan sin triggers (superusuario).
// Otra empresa tiene su propio V-0012 que antes era el #187: nunca tiene que aparecer.
c.sql(`set session_replication_role = replica;
  update public.viajes set numero_anterior = 187 where id = '${V12}';
  update public.viajes set numero_anterior = 12 where id = '${V5}';
  insert into public.viajes (empresa_id, numero, numero_anterior, fecha_salida, origen, destino)
  values ('00000000-0000-4000-8000-000000000002', 12, 187, public.hoy_ar(), 'Ciudad ajena', 'Destino ajeno');`);
// Un auto cuyo chasis termina en V12345: «V12345» tiene que encontrarlo (con V se buscan viajes y autos)
const AUTO_V = c.sql(`select v.id from public.vehiculos v where v.empresa_id = '${A}' and v.vin is null and v.dominio is null
  and not exists (select 1 from public.items_viaje i where i.vehiculo_id = v.id and i.fecha_entrega is not null) order by v.id limit 1`);
c.sql(`select set_config('rovirosa.motivo', 'prueba', false); update public.vehiculos set vin = 'WAUZZZ8KXAV12345' where id = '${AUTO_V}'`);
const [RUTA12, RUTA5] = [V12, V5].map((id) => c.sql(`select origen || ' → ' || destino from public.viajes where id = '${id}'`));

/** Busca desde la pantalla Buscar y devuelve el texto de la sección «Viaje». */
async function buscar(page, q) {
  await page.goto(`${c.APP}/buscar?q=${encodeURIComponent(q)}`);
  await c.texto(page);
  const seccion = page.locator("section[aria-labelledby='viajes-encontrados']");
  return (await seccion.count()) ? await seccion.innerText() : "";
}

(async () => {
  const navegador = await c.abrirNavegador();
  const cel = await c.nuevaPagina(navegador);
  await c.entrar(cel, "dueno@demo.com");

  // 1. Buscar: label, placeholder y el código nuevo en sus formas
  await cel.goto(`${c.APP}/buscar`);
  let t = await c.texto(cel);
  c.ok(t.includes("Patente, N.º de chasis o código de viaje"), "Label: «Patente, N.º de chasis o código de viaje»");
  c.ok((await cel.locator("#buscar-auto").getAttribute("placeholder")) === "AB 123 CD, …392124 o V-0012", "Placeholder con patente, chasis y código");
  c.ok((await cel.locator("h1").innerText()).trim() === "Buscar", "Título «Buscar»");

  let v = await buscar(cel, "V-0012");
  c.ok(v.startsWith("Viaje") && v.includes("V-0012") && v.includes(RUTA12) && !v.includes("antes #"), `V-0012: una tarjeta con el código y ${RUTA12}, sin «antes»`);
  c.ok((await cel.locator("section[aria-labelledby='viajes-encontrados'] li").count()) === 1, "V-0012: un solo viaje (no trae el V-0012 de otra empresa)");
  c.ok(!v.includes("Ciudad ajena") && !(await c.texto(cel)).includes("Ciudad ajena"), "Nunca aparece el viaje de otra empresa");
  c.ok(/V-0012 · \d\d\/\d\d\/\d{4}/.test(v) && /Programado|En retiro|En viaje|Entregado|Cerrado|Reprogramado|Cancelado/.test(v), "La tarjeta muestra código, fecha y estado");
  c.ok(await c.sinScrollHorizontal(cel), "Resultado por código sin scroll horizontal a 375 px");
  await cel.screenshot({ path: `${c.CAPTURAS}/codigo-1-buscar-V-0012-cel.png`, fullPage: true });

  v = await buscar(cel, "v12");
  c.ok(v.includes("V-0012") && (await cel.locator("section[aria-labelledby='viajes-encontrados'] li").count()) === 1, "v12 (minúscula, sin guion) encuentra el V-0012");

  // #12: el V-0012 de hoy y, debajo, el que antes era el #12 (hoy V-0005)
  v = await buscar(cel, "#12");
  const tarjetas = await cel.locator("section[aria-labelledby='viajes-encontrados'] li").allInnerTexts();
  c.ok(v.startsWith("Viajes") && tarjetas.length === 2, `#12 trae 2 viajes (${tarjetas.length})`);
  c.ok(tarjetas[0]?.includes("V-0012") && !tarjetas[0]?.includes("antes #"), "Primero el que hoy es el V-0012");
  c.ok(tarjetas[1]?.includes("V-0005 · antes #12") && tarjetas[1]?.includes(RUTA5), "Después el V-0005 con «antes #12» (coincidió por el número viejo)");
  c.ok(!(await c.texto(cel)).includes("Ciudad ajena"), "#12 no trae viajes de otra empresa");
  await cel.screenshot({ path: `${c.CAPTURAS}/codigo-2-buscar-numeral-12-cel.png`, fullPage: true });

  // Número viejo de un documento ya enviado: 187 y #187
  for (const q of ["187", "#187"]) {
    v = await buscar(cel, q);
    c.ok(v.includes("V-0012 · antes #187") && (await cel.locator("section[aria-labelledby='viajes-encontrados'] li").count()) === 1, `${q}: encuentra el V-0012 por su número de antes, sin el de otra empresa`);
  }
  // Tocar la tarjeta abre el detalle
  await Promise.all([cel.waitForURL(new RegExp(`/viajes/${V12}$`)), cel.click("section[aria-labelledby='viajes-encontrados'] li a")]);
  c.ok(true, "Tocar la tarjeta del viaje abre el detalle");

  // 2. Detalle: «Viaje V-0012» y «Antes: #187»; sin «Antes» si el número no cambió
  t = await c.texto(cel);
  c.ok(t.includes("Viaje V-0012") && t.includes("Antes: #187"), "Detalle: «Viaje V-0012» y debajo «Antes: #187»");
  const antes = cel.locator("p", { hasText: /^Antes: #187$/ });
  c.ok((await antes.getAttribute("class"))?.includes("text-tinta-3") && (await antes.getAttribute("class"))?.includes("text-sm"), "«Antes: #187» en text-sm text-tinta-3");
  c.ok(!/#12\b/.test(t), "El detalle no muestra «#12»");
  c.ok(await c.sinScrollHorizontal(cel), "Detalle sin scroll horizontal a 375 px");
  await cel.screenshot({ path: `${c.CAPTURAS}/codigo-3-detalle-cel.png`, fullPage: true });
  await cel.goto(`${c.APP}/viajes/${V1}`);
  t = await c.texto(cel);
  c.ok(t.includes("Viaje V-0001") && !t.includes("Antes:"), "Un viaje que conservó su número no muestra «Antes»");

  // 3. Lista del celular: el código en cada tarjeta y el buscador de Viajes reconoce el código
  await cel.goto(`${c.APP}/viajes`);
  t = await c.texto(cel);
  c.ok(/V-\d{4} · \d\d\/\d\d\/\d{4}/.test(t) && !/#\d+ ·/.test(t), "Lista (celular): cada viaje con su código V-0000, nunca «#n»");
  const campo = "input[aria-label='Buscar por patente, chasis o código de viaje']";
  c.ok((await cel.locator(campo).getAttribute("placeholder")) === "Patente, chasis o código", "El buscador de Viajes dice «Patente, chasis o código»");
  await cel.fill(campo, "v12");
  await Promise.all([cel.waitForURL(/\/buscar\?q=v12/), cel.press(campo, "Enter")]);
  c.ok((await c.texto(cel)).includes("V-0012"), "Desde Viajes, «v12» lleva a Buscar con el viaje");
  await cel.screenshot({ path: `${c.CAPTURAS}/codigo-4-lista-cel.png`, fullPage: false });

  // 4. Código sin viaje: «No hay ningún viaje V-0099.»; con V, además el mensaje corto de autos
  await buscar(cel, "V-0099");
  t = await c.texto(cel);
  c.ok(t.includes("No hay ningún viaje V-0099.") && t.includes("No encontramos ningún auto con «V-0099».") && !t.includes("Los autos cargados antes"),
    "V-0099 sin resultados: los dos mensajes cortos (viaje y auto)");
  await buscar(cel, "#99");
  t = await c.texto(cel);
  c.ok(t.includes("No hay ningún viaje V-0099.") && !t.includes("ningún auto"), "#99 sin resultados: solo «No hay ningún viaje V-0099.» (# es solo viajes)");
  await cel.screenshot({ path: `${c.CAPTURAS}/codigo-8-sin-viaje-cel.png`, fullPage: false });
  // Con V también se buscan autos: V12345 encuentra el chasis …V12345 y avisa que no hay ese viaje
  await buscar(cel, "V12345");
  t = await c.texto(cel);
  c.ok(t.includes("WAUZZZ8KXAV12345") && t.includes("No hay ningún viaje V-12345."), "«V12345» busca autos también: encuentra el chasis …V12345 (y no hay viaje V-12345)");
  c.ok(await c.sinScrollHorizontal(cel), "Sin scroll horizontal a 375 px");

  // 5. Computadora: menú «Buscar», lista con columna «Código», búsqueda y detalle
  const pc = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(pc, "dueno@demo.com");
  await pc.goto(`${c.APP}/viajes`);
  await c.texto(pc);
  const menu = pc.locator("[data-menu-lateral] a[href='/buscar']");
  c.ok((await menu.innerText()).trim().startsWith("Buscar") && !(await menu.innerText()).includes("Buscar auto"), "Menú lateral: «Buscar»");
  c.ok((await pc.locator("table thead th", { hasText: "Código" }).count()) === 1, "Lista (computadora): columna «Código»");
  const codigos = (await pc.locator("table tbody tr td:first-child").allInnerTexts()).map((x) => x.trim());
  c.ok(codigos.length > 0 && codigos.every((x) => /^V-\d{4}$/.test(x)), `Cada fila con su código (${codigos.slice(0, 3).join(", ")}…)`);
  c.ok(await c.sinScrollHorizontal(pc), "Lista sin scroll horizontal a 1280 px");
  await pc.screenshot({ path: `${c.CAPTURAS}/codigo-5-lista-pc.png`, fullPage: false });

  await Promise.all([pc.waitForURL(/\/buscar$/), menu.click()]);
  await pc.fill("#buscar-auto", "#12");
  await Promise.all([pc.waitForURL(/\/buscar\?q=%2312/), pc.click("main button:has-text('Buscar')")]);
  t = await c.texto(pc);
  c.ok(t.includes("V-0012") && t.includes("V-0005 · antes #12") && !t.includes("Ciudad ajena"), "A 1280 px, #12 trae el V-0012 y el V-0005 (antes #12)");
  c.ok(await c.sinScrollHorizontal(pc), "Buscar sin scroll horizontal a 1280 px");
  await pc.screenshot({ path: `${c.CAPTURAS}/codigo-6-buscar-pc.png`, fullPage: true });

  await pc.goto(`${c.APP}/viajes/${V12}`);
  t = await c.texto(pc);
  c.ok(t.includes("Viaje V-0012") && t.includes("Antes: #187"), "Detalle a 1280 px: «Viaje V-0012» y «Antes: #187»");
  c.ok(await c.sinScrollHorizontal(pc), "Detalle sin scroll horizontal a 1280 px");
  await pc.screenshot({ path: `${c.CAPTURAS}/codigo-7-detalle-pc.png`, fullPage: true });

  // 6. Otra empresa: su V-0012 es el suyo; no ve los de Rovirosa ni por número viejo
  const otra = await c.nuevaPagina(navegador);
  await c.entrar(otra, "otra@demo.com");
  v = await buscar(otra, "#12");
  c.ok(v.includes("Ciudad ajena") && !v.includes(RUTA12) && (await otra.locator("section[aria-labelledby='viajes-encontrados'] li").count()) === 1, "La otra empresa encuentra solo su V-0012");

  c.ok(cel.errores.length === 0 && pc.errores.length === 0 && otra.errores.length === 0, `Sin errores de JavaScript ${[...cel.errores, ...pc.errores, ...otra.errores].join(" ")}`);
  await navegador.close();
  c.terminar();
})();
