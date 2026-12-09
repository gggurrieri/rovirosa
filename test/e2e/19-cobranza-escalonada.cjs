// Cobranza escalonada: 1.º y 2.º recordatorio, "Para que llames vos" y plazos por empresa.
const c = require("./comun.cjs");

const EMPRESA = "00000000-0000-4000-8000-000000000001";
const NORTE = c.sql("select id from public.clientes where nombre like 'Concesionaria Norte%'");
// Las e2e corren con la fecha real: los plazos se fijan según cuántos días debe Norte hoy.
const N = Number(c.sql(`select public.hoy_ar() - min(fecha_entrega) from public.v_items_saldo where cliente_id = '${NORTE}' and saldo_centavos > 0 and fecha_entrega is not null`));
// Norte en el 2.º recordatorio; el resto (deudas más nuevas), en el 1.º o al día.
c.sql(`update public.empresas set recordatorio_1_dias = 1, recordatorio_2_dias = ${N - 1}, aviso_dueno_dias = ${N + 30} where id = '${EMPRESA}'`);

async function capturarWhatsApp(page) {
  const abiertos = [];
  await page.context().route("https://wa.me/**", (ruta) => {
    abiertos.push(ruta.request().url());
    return ruta.fulfill({ status: 200, contentType: "text/html", body: "<p>WhatsApp</p>" });
  });
  return abiertos;
}

(async () => {
  const navegador = await c.abrirNavegador();

  // 1. Rodrigo en el celular: Norte pide el 2.º recordatorio, que sale con el mensaje firme
  const cel = await c.nuevaPagina(navegador);
  const abiertos = await capturarWhatsApp(cel);
  await c.entrar(cel, "dueno@demo.com");
  const norteEnLista = cel.locator("section[aria-label='Para reclamar por WhatsApp'] li:has-text('Concesionaria Norte')");
  c.ok((await norteEnLista.innerText()).includes("2.º recordatorio") && (await norteEnLista.innerText()).includes(`debe desde hace ${N} días`),
    `Inicio: Norte aparece con "2.º recordatorio" y hace cuántos días debe (${N})`);
  c.ok(await c.sinScrollHorizontal(cel), "Inicio con las etapas, sin scroll horizontal a 375 px");
  await cel.screenshot({ path: `${c.CAPTURAS}/cobranza-1-inicio.png`, fullPage: true });
  await Promise.all([cel.waitForURL(/wa\.me/), norteEnLista.locator("button:has-text('Recordar')").click()]);
  const texto = new URL(abiertos[0]).searchParams.get("text") ?? "";
  c.ok(texto.includes("te escribo de nuevo") && texto.includes("¿Me confirmás cuándo lo podés transferir?") && texto.includes("$ 2.700.000"),
    "El 2.º recordatorio sale con el mensaje firme y el monto");
  c.ok(c.sql(`select etapa || canal from public.recordatorios where cliente_id = '${NORTE}'`) === "2whatsapp", "Queda anotado como 2.º recordatorio por WhatsApp");
  await cel.goto(`${c.APP}/`);
  c.ok((await cel.locator("section[aria-label='Para reclamar por WhatsApp'] li:has-text('Concesionaria Norte')").count()) === 0, "Ya recordado, Norte sale de \"Para reclamar\"");

  // 2. Plazos desde Datos para cobrar (computadora): primero uno inválido, después Norte pasa a "llamalo vos"
  const pc = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(pc, "dueno@demo.com");
  await pc.goto(`${c.APP}/mas/datos-cobro`);
  await pc.fill("input[name=dias1]", "15");
  await pc.fill("input[name=dias2]", "7");
  await pc.click("button:has-text('Guardar')");
  await pc.waitForSelector("form [role=alert]");
  c.ok((await pc.locator("form [role=alert]").innerText()).includes("de menor a mayor"), "Plazos desordenados: avisa y no guarda");
  await pc.click("[aria-label='Qué recordatorio ver'] button:has-text('2.º')");
  c.ok((await pc.locator("section[aria-label='Vista previa']").innerText()).includes("te escribo de nuevo"), "La vista previa muestra el 2.º recordatorio");
  await pc.fill("input[name=dias1]", "1");
  await pc.fill("input[name=dias2]", "2");
  await pc.fill("input[name=dias3]", String(N - 1));
  await Promise.all([pc.waitForURL(/guardado=1/), pc.click("button:has-text('Guardar')")]);
  c.ok(c.sql(`select recordatorio_1_dias || '/' || recordatorio_2_dias || '/' || aviso_dueno_dias from public.empresas where id = '${EMPRESA}'`) === `1/2/${N - 1}`, "Se guardan los plazos nuevos");

  // 3. "Para que llames vos": llamar y "Ya lo llamé"
  await cel.goto(`${c.APP}/`);
  const llamar = cel.locator("section[aria-label='Para que llames vos'] li:has-text('Concesionaria Norte')");
  c.ok((await llamar.count()) === 1, "Pasado el último plazo, Norte aparece en \"Para que llames vos\"");
  c.ok((await llamar.locator("a:has-text('Llamar')").getAttribute("href")) === "tel:+5491100000000", "El botón Llamar marca el número del cliente");
  await cel.screenshot({ path: `${c.CAPTURAS}/cobranza-2-llamar.png`, fullPage: true });
  await llamar.locator("button:has-text('Ya lo llamé')").click();
  await cel.waitForFunction(() => !document.querySelector("section[aria-label='Para que llames vos']"));
  c.ok(c.sql(`select count(*) from public.recordatorios where cliente_id = '${NORTE}' and canal = 'llamada' and etapa = 3`) === "1", "\"Ya lo llamé\" deja constancia y Norte sale de la lista");

  // 4. Cobros y ficha muestran la etapa
  await pc.goto(`${c.APP}/cobros`);
  const tCobros = await c.texto(pc);
  c.ok(tCobros.includes("2.º recordatorio"), "Cobros marca en \"Quién me debe\" el recordatorio que toca a cada cliente");
  await pc.goto(`${c.APP}/clientes/${NORTE}`);
  const tFicha = await c.texto(pc);
  c.ok(tFicha.includes("Ya lo llamaste hoy") && tFicha.includes("📞 llamada") && tFicha.includes("2.º recordatorio"), "La ficha muestra la llamada y el 2.º recordatorio en el historial");
  await pc.screenshot({ path: `${c.CAPTURAS}/cobranza-3-ficha.png`, fullPage: true });

  // 5. Otra empresa no ve la cobranza de Rovirosa
  const otra = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(otra, "otra@demo.com");
  await otra.goto(`${c.APP}/cobros`);
  c.ok(!(await c.texto(otra)).includes("Concesionaria Norte"), "Otra empresa no ve los clientes ni las etapas de Rovirosa");

  for (const p of [cel, pc, otra]) c.ok(p.errores.length === 0, `Sin errores de JavaScript ${p.errores.join(" ")}`);
  await navegador.close();
  c.terminar();
})();
