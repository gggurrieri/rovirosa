// Cobros: «Últimos pagos» muestra solo los 5 más nuevos y lleva a «Todos los pagos», con filtros
// en la URL, total cobrado sin anulados, grilla en la computadora y exportación a Excel (CSV).
const c = require("./comun.cjs");

const vigentes = Number(c.sql("select count(*) from public.pagos where anulado_en is null"));
const todos = Number(c.sql("select count(*) from public.pagos"));
const NORTE = c.sql("select id from public.clientes where nombre like 'Concesionaria Norte%'");
const pagosNorte = Number(c.sql(`select count(*) from public.pagos where anulado_en is null and cliente_id = '${NORTE}'`));
const cobradoNorte = Number(c.sql(`select coalesce(sum(monto_centavos), 0) from public.pagos where anulado_en is null and cliente_id = '${NORTE}' and moneda = 'ARS'`));

(async () => {
  const navegador = await c.abrirNavegador();

  // Celular
  const cel = await c.nuevaPagina(navegador);
  await c.entrar(cel, "dueno@demo.com");
  await cel.goto(`${c.APP}/cobros`);
  await c.texto(cel);
  const filas = await cel.locator("section:has(h2:text('Últimos pagos')) li[data-pago]").count();
  c.ok(filas === Math.min(5, todos), `Últimos pagos muestra ${filas} (los 5 más nuevos)`);
  const verTodos = cel.getByRole("link", { name: `Ver todos los pagos (${vigentes})` });
  c.ok((await verTodos.count()) === 1, "Link «Ver todos los pagos» con la cantidad");
  await Promise.all([cel.waitForURL(/\/cobros\/pagos$/), verTodos.click()]);
  let t = await c.texto(cel);
  c.ok(t.includes(`Todos los pagos (${vigentes})`), `Sin filtros muestra los ${vigentes} vigentes`);
  c.ok(await c.sinScrollHorizontal(cel), "Todos los pagos sin scroll horizontal a 375 px");
  c.ok(!(await cel.locator("form select[name=cliente]").isVisible()), "En el celular los filtros arrancan plegados");
  await cel.screenshot({ path: `${c.CAPTURAS}/54-pagos-375.png`, fullPage: true });

  await cel.click("button:has-text('Filtrar')");
  await cel.selectOption("select[name=cliente]", NORTE);
  await Promise.all([cel.waitForURL(/cliente=/), cel.click("button:has-text('Aplicar')")]);
  t = await c.texto(cel);
  c.ok(t.includes(`Todos los pagos (${pagosNorte})`) && t.includes(`Cobrado ${c.plata(cobradoNorte)}`),
    `Filtro por cliente: ${pagosNorte} pagos y el total cobrado de Concesionaria Norte`);
  c.ok(t.includes("Filtrar (1 filtro)"), "El botón dice cuántos filtros hay");

  // Fechas al revés: se dan vuelta y se avisa
  await cel.goto(`${c.APP}/cobros/pagos?desde=2026-12-31&hasta=2026-01-01`);
  t = await c.texto(cel);
  c.ok(t.includes("Las fechas estaban al revés"), "Fechas al revés: avisa y busca igual");

  // Links rotos o escritos a mano: nunca la pantalla de error
  await cel.goto(`${c.APP}/cobros/pagos?pagina=999`);
  t = await c.texto(cel);
  c.ok(!cel.url().includes("pagina=999") && t.includes(`Todos los pagos (${vigentes})`), "Una página que no existe lleva a la última");
  await cel.goto(`${c.APP}/cobros/pagos?desde=2026-02-30&hasta=2026-13-45`);
  t = await c.texto(cel);
  c.ok(t.includes(`Todos los pagos (${vigentes})`), "Una fecha que no existe se ignora");
  const csvMalo = await cel.request.get(`${c.APP}/cobros/pagos/exportar?desde=2026-02-30`);
  c.ok(csvMalo.status() === 200, "Exportar con una fecha que no existe no da error");

  // Filtro sin resultados
  await cel.goto(`${c.APP}/cobros/pagos?medio=cheque&desde=2000-01-01&hasta=2000-01-02`);
  t = await c.texto(cel);
  c.ok(t.includes("No hay pagos con esos filtros") && t.includes("Limpiar filtros"), "Sin resultados: lo dice y ofrece limpiar");

  // Computadora
  const pc = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(pc, "dueno@demo.com");
  await pc.goto(`${c.APP}/cobros/pagos`);
  await c.texto(pc);
  const filasTabla = await pc.locator("table tbody tr").count();
  c.ok(filasTabla === Math.min(50, vigentes), `Grilla con ${filasTabla} filas`);
  c.ok(await c.sinScrollHorizontal(pc), "Todos los pagos sin scroll horizontal a 1280 px");
  await pc.screenshot({ path: `${c.CAPTURAS}/54-pagos-1280.png`, fullPage: true });

  // En la computadora el filtro se aplica solo al cambiarlo
  await Promise.all([pc.waitForURL(/anulados=1/), pc.check("input[name=anulados]")]);
  t = await c.texto(pc);
  c.ok(t.includes(`Todos los pagos (${todos})`), "Mostrar anulados suma los anulados a la lista");
  if (todos > vigentes) c.ok(t.includes("Los pagos anulados se muestran pero no suman"), "Avisa que los anulados no suman");

  // Exportar a Excel con los mismos filtros
  const exportar = pc.locator("a:has-text('Exportar a Excel')");
  c.ok((await exportar.getAttribute("href")) === "/cobros/pagos/exportar?anulados=1", "Exportar lleva los filtros de la pantalla");
  const csv = await pc.request.get(`${c.APP}/cobros/pagos/exportar?anulados=1`);
  const cuerpo = await csv.text();
  const lineas = cuerpo.replace(/^﻿/, "").trim().split(/\r?\n/);
  c.ok(csv.headers()["content-type"].includes("text/csv") && /attachment; filename="pagos-\d{4}-\d{2}-\d{2}\.csv"/.test(csv.headers()["content-disposition"]),
    "El CSV se descarga como pagos-AAAA-MM-DD.csv");
  c.ok(lineas[0].startsWith("Fecha;Cliente;Monto $;Monto US$;Medio") && lineas.length === todos + 1, `CSV con encabezado y ${todos} pagos`);

  // Sin sesión no se exporta
  const anonimo = await navegador.newContext();
  const sinLogin = await anonimo.request.get(`${c.APP}/cobros/pagos/exportar`, { maxRedirects: 0 });
  c.ok(!(sinLogin.headers()["content-type"] ?? "").includes("text/csv"), "Sin sesión no hay CSV");

  // Un pago viejo cargado recién aparece primero en «Últimos pagos» (orden de carga, no de fecha)
  const VIEJO = "54545454-0000-4000-8000-000000000001";
  c.sql(`select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-4000-8000-000000000001', false);
    select public.registrar_pago('${VIEJO}', '${NORTE}', public.hoy_ar() - 60, 1234500, 'ARS');`);
  await cel.goto(`${c.APP}/cobros`);
  await c.texto(cel);
  const primero = await cel.locator("section:has(h2:text('Últimos pagos')) li[data-pago]").first().getAttribute("data-pago");
  c.ok(primero === VIEJO, "Un pago con fecha de hace 2 meses, cargado recién, aparece primero");

  await navegador.close();
  c.terminar();
})();
