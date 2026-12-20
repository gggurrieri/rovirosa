// Costos fijos: administración carga el seguro de una unidad (mensual, en pesos) y el contador
// (anual, en dólares); sin cotización del dólar avisa y no lo suma. Un aumento desde el mes que viene
// no cambia este mes; anularlo vuelve al monto anterior; dar de baja. Métricas descuenta el total.
const c = require("./comun.cjs");

const EMPRESA = "00000000-0000-4000-8000-000000000001";
c.sql(`insert into auth.users (id, email) values ('aaaaaaaa-0000-4000-8000-0000000000a6', 'costos@demo.com') on conflict do nothing`);
c.sql(`insert into public.perfiles (user_id, empresa_id, nombre, rol) values
  ('aaaaaaaa-0000-4000-8000-0000000000a6', '${EMPRESA}', 'Administración costos', 'administrativo') on conflict do nothing`);
c.sql(`delete from public.cotizaciones where empresa_id = '${EMPRESA}' and moneda = 'USD'`);
// Para ver la ganancia en Métricas, el dueño habilitó al administrativo (20270114; por defecto no la ve).
c.sql(`update public.empresas set admin_ve_ganancia = true where id = '${EMPRESA}'`);

const MES = c.hoyAR.slice(0, 7);
const [A, M] = MES.split("-").map(Number);
const SIGUIENTE = M === 12 ? `${A + 1}-01` : `${A}-${String(M + 1).padStart(2, "0")}`;

(async () => {
  const navegador = await c.abrirNavegador();
  const cel = await c.nuevaPagina(navegador, { ancho: 375 });
  await c.entrar(cel, "costos@demo.com");

  // 1. Desde Gastos se llega; sin costos, lo dice y no desborda
  await cel.goto(`${c.APP}/gastos`);
  await cel.click("a:has-text('Costos fijos')");
  await cel.waitForURL(/\/gastos\/costos-fijos/);
  c.ok((await c.texto(cel)).includes("Todavía no cargaste costos fijos"), "Administración entra desde Gastos y ve que todavía no hay costos");
  c.ok(await c.sinScrollHorizontal(cel), "Costos fijos sin scroll horizontal a 375 px");

  // 2. Seguro del Mosquito 1: $ 450.000 por mes, con el botón rápido
  const form = cel.locator("form[aria-label='Agregar un costo fijo']");
  await form.locator("button:has-text('Seguro')").click();
  await form.locator("input[name=monto]").fill("450000");
  await form.locator("select[name=unidad_id]").selectOption({ label: "Mosquito 1" });
  await Promise.all([cel.waitForURL(/guardado=1/), form.locator("button[type=submit]").click()]);
  let t = await c.texto(cel);
  c.ok(t.includes("Costo guardado") && t.includes("Seguro") && t.includes("Mosquito 1") && t.includes("$ 450.000"), "Carga el seguro del Mosquito 1 por $ 450.000 por mes");
  c.ok((await cel.locator("section[aria-label='Total del mes'] [data-monto]").innerText()).includes("$ 450.000"), "El total del mes es $ 450.000");
  await cel.screenshot({ path: `${c.CAPTURAS}/costos-1-celular.png`, fullPage: true });

  // 3. Contador: US$ 1.200 por año, de toda la empresa. Sin cotización no se suma y avisa
  await form.locator("input[name=nombre]").fill("Contador");
  await form.locator("input[name=monto]").fill("1200");
  await form.locator("[role=radio]:has-text('US$')").click();
  await form.locator("label:has-text('Por año')").click();
  await Promise.all([cel.waitForURL(/guardado=1/), form.locator("button[type=submit]").click()]);
  await cel.locator("li[aria-label='Contador']").waitFor();
  t = await c.texto(cel);
  c.ok(t.includes("Toda la empresa") && t.includes("US$ 100") && t.includes("US$ 1.200 por año"), "El contador anual en dólares se ve repartido: US$ 100 por mes");
  c.ok(t.includes("1 costo en dólares que no se suma") && (await cel.locator("section[aria-label='Total del mes'] [data-monto]").innerText()).includes("$ 450.000"),
    "Sin cotización del dólar no inventa: avisa y no lo suma");

  // Con el dólar a $ 1.000 se suma: 450.000 + 100 × 1.000
  c.sql(`insert into public.cotizaciones (empresa_id, moneda, valor) values ('${EMPRESA}', 'USD', 1000)`);
  await cel.reload();
  c.ok((await cel.locator("section[aria-label='Total del mes'] [data-monto]").innerText()).includes("$ 550.000"), "Con la cotización cargada, el total es $ 550.000");

  // 4. Aumento del seguro desde el mes que viene: este mes no cambia
  const seguro = cel.locator("li[aria-label='Seguro']").first();
  await seguro.locator("button:has-text('Cambiar monto')").click();
  await seguro.locator("input").first().fill("520000");
  await seguro.locator("select").selectOption(SIGUIENTE);
  await seguro.locator("button:has-text('Guardar monto')").click();
  await cel.locator("text=Nuevo monto desde").waitFor();
  t = await c.texto(cel);
  c.ok(t.includes("después cambia") && t.includes("$ 520.000") && (await cel.locator("section[aria-label='Total del mes'] [data-monto]").innerText()).includes("$ 550.000"),
    "El aumento queda para el mes que viene y este mes sigue en $ 550.000");
  c.ok(c.sql(`select count(*) from public.costos_fijos where nombre = 'Seguro' and empresa_id = '${EMPRESA}'`) === "2", "La base guarda los dos montos (historia)");

  // 5. Métricas descuenta los costos fijos del mes
  await cel.goto(`${c.APP}/metricas`);
  const ganancia = cel.locator("section[aria-label='Ganancia']");
  await ganancia.waitFor();
  const tg = (await ganancia.innerText()).replace(/\s+/g, " ");
  c.ok(tg.includes("Costos fijos $ 550.000") && tg.includes("− costos fijos") && !tg.includes("Cargá tus costos fijos"), "Métricas muestra y descuenta los $ 550.000 de costos fijos del mes");

  // 6. Anular el aumento (cargado por error): vuelve a quedar vigente el anterior
  await cel.goto(`${c.APP}/gastos/costos-fijos`);
  const aumento = cel.locator("li[aria-label='Seguro']").filter({ hasText: "Nuevo monto desde" });
  await aumento.locator("button:has-text('Anular')").click();
  await aumento.locator("input").fill("Era de otra póliza");
  await aumento.locator("form button:has-text('Anular')").click();
  await cel.locator("text=Nuevo monto desde").waitFor({ state: "detached" });
  c.ok((await cel.locator("li[aria-label='Seguro']").count()) === 1 && !(await c.texto(cel)).includes("después cambia"), "Anular el aumento deja el seguro como estaba");

  // 7. Dar de baja el contador este mes: cuenta este mes y después no
  const contador = cel.locator("li[aria-label='Contador']");
  await contador.locator("button:has-text('Dar de baja')").click();
  await contador.locator("select").selectOption(MES);
  await contador.locator("form button:has-text('Dar de baja')").click();
  await cel.locator("text=(dado de baja)").waitFor();
  c.ok(c.sql(`select to_char(hasta, 'YYYY-MM') from public.costos_fijos where nombre = 'Contador' and empresa_id = '${EMPRESA}'`) === MES, "Dar de baja deja este mes como el último");

  // 8. En la compu: dos columnas sin desbordar
  const pc = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(pc, "costos@demo.com");
  await pc.goto(`${c.APP}/gastos/costos-fijos`);
  await c.texto(pc);
  c.ok(await c.sinScrollHorizontal(pc), "Costos fijos sin scroll horizontal a 1280 px");
  await pc.screenshot({ path: `${c.CAPTURAS}/costos-2-compu.png`, fullPage: true });
  await pc.goto(`${c.APP}/metricas`);
  await pc.locator("section[aria-label='Ganancia']").waitFor();
  c.ok(await c.sinScrollHorizontal(pc), "Métricas con los costos fijos sin scroll horizontal a 1280 px");
  await pc.locator("section[aria-label='Ganancia']").screenshot({ path: `${c.CAPTURAS}/costos-3-metricas.png` });

  await c.terminar(navegador);
})();
