// Cobros arranca en "Vencidos": lo urgente para reclamar, sin bajar por toda la lista.
const c = require("./comun.cjs");

const cuenta = (filtro) =>
  Number(c.sql(`select count(distinct cliente_id) from v_items_saldo where saldo_centavos > 0 and estado_cobro <> 'cancelado' ${filtro}`));
const tarjetas = (page) => page.locator("section:has(h2:text('Quién me debe')) > ul > li");
const pestana = (page) => page.locator("nav[aria-label='Qué clientes ver'] [aria-current=page]").innerText();

(async () => {
  const navegador = await c.abrirNavegador();
  const cel = await c.nuevaPagina(navegador);
  await c.entrar(cel, "dueno@demo.com");
  const vencidos = cuenta("and vencido");
  const todos = cuenta("");
  c.ok(vencidos > 0 && todos > vencidos, `Datos de prueba: ${vencidos} clientes con vencidos de ${todos}`);

  // 1. Sin elegir, arranca en Vencidos y solo muestra clientes con algo vencido
  await cel.goto(`${c.APP}/cobros`);
  await c.texto(cel);
  c.ok((await pestana(cel)) === `Vencidos (${vencidos})`, `Arranca en "Vencidos (${vencidos})"`);
  c.ok((await cel.locator(`nav[aria-label='Qué clientes ver'] a:has-text('Todos (${todos})')`).count()) === 1, `Ofrece "Todos (${todos})"`);
  const lista = await tarjetas(cel).allInnerTexts();
  c.ok(lista.length === vencidos && lista.every((t) => t.includes("Vencido:")), `Lista ${lista.length} clientes, todos con vencido`);
  c.ok((await cel.locator("text=/restantes?$/").count()) === 0, "Con menos de 10 no ofrece ver más");
  c.ok(await c.sinScrollHorizontal(cel), "Cobros sin scroll horizontal a 375 px");
  await cel.screenshot({ path: `${c.CAPTURAS}/cobros-vencidos.png`, fullPage: true });

  // 2. Un toque a "Todos"
  await Promise.all([cel.waitForURL(/cobros\?ver=todos$/), cel.click("nav[aria-label='Qué clientes ver'] >> text=Todos")]);
  await c.texto(cel);
  c.ok((await pestana(cel)) === `Todos (${todos})` && (await tarjetas(cel).count()) === Math.min(todos, 10), `"Todos" lista ${todos} clientes`);

  // 3. Los cuadros de Inicio abren la pestaña que corresponde a su número
  await cel.goto(`${c.APP}/`);
  await Promise.all([cel.waitForURL(/cobros\?ver=vencidos$/), cel.click("a:has(span:text-is('Vencido'))")]);
  c.ok((await pestana(cel)) === `Vencidos (${vencidos})`, "Inicio → Vencido abre la pestaña Vencidos");
  await cel.goto(`${c.APP}/`);
  await Promise.all([cel.waitForURL(/cobros\?ver=todos$/), cel.click("a:has(span:text-is('Por cobrar'))")]);
  c.ok((await pestana(cel)) === `Todos (${todos})`, "Inicio → Por cobrar abre la pestaña Todos");

  // 4. Un valor raro en la dirección no rompe la pantalla
  await cel.goto(`${c.APP}/cobros?ver=<script>&completo=x`);
  await c.texto(cel);
  c.ok((await pestana(cel)) === `Vencidos (${vencidos})`, "Dirección con valor raro: muestra Vencidos");

  // 5. Sin nada vencido arranca en Todos y "Vencidos (0)" no se puede tocar
  const plazo = c.sql("select dias_vencimiento from empresas where nombre = 'Rovirosa (demo)'");
  c.sql("update empresas set dias_vencimiento = 3650 where nombre = 'Rovirosa (demo)'");
  try {
    await cel.goto(`${c.APP}/cobros?ver=vencidos`);
    await c.texto(cel);
    c.ok((await pestana(cel)) === `Todos (${todos})`, "Sin vencidos: muestra Todos aunque pidan Vencidos");
    c.ok((await cel.locator("nav[aria-label='Qué clientes ver'] [aria-disabled=true]").innerText()) === "Vencidos (0)", `"Vencidos (0)" desactivado`);
  } finally {
    c.sql(`update empresas set dias_vencimiento = ${Number(plazo)} where nombre = 'Rovirosa (demo)'`);
  }

  // 6. Pesos y dólares no se mezclan: quien debe en dólares va después de todos los que deben pesos
  c.sql("update empresas set dias_vencimiento = 3650 where nombre = 'Rovirosa (demo)'"); // todos al día: solo cuenta la moneda
  const ids = c.sql("select string_agg(id::text, ',') from v_items_saldo where cliente_nombre like 'Juan Pérez%' and saldo_centavos > 0");
  const enLista = ids.split(",").map((x) => `'${x}'`).join(",");
  c.sql(`update items_viaje set moneda = 'USD' where id in (${enLista})`);
  try {
    await cel.goto(`${c.APP}/cobros?ver=todos`);
    await c.texto(cel);
    const nombres = await tarjetas(cel).evaluateAll((els) => els.map((e) => e.querySelector("p")?.textContent ?? ""));
    c.ok(nombres.length === todos && nombres.at(-1).startsWith("Juan Pérez"), `Quien debe en dólares queda último (${nombres.map((n) => n.split(" ")[0]).join(" > ")})`);
  } finally {
    c.sql(`update items_viaje set moneda = 'ARS' where id in (${enLista})`);
    c.sql(`update empresas set dias_vencimiento = ${Number(plazo)} where nombre = 'Rovirosa (demo)'`);
  }

  // 7. En la compu, lo mismo
  const pc = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(pc, "dueno@demo.com");
  await pc.goto(`${c.APP}/cobros`);
  await c.texto(pc);
  c.ok((await pestana(pc)) === `Vencidos (${vencidos})`, "A 1280 px también arranca en Vencidos");
  c.ok(await c.sinScrollHorizontal(pc), "Cobros sin scroll horizontal a 1280 px");

  c.ok(cel.errores.length === 0 && pc.errores.length === 0, `Sin errores de JavaScript ${[...cel.errores, ...pc.errores].join(" ")}`);
  await navegador.close();
  c.terminar();
})();
