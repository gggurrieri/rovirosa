// En el celular, empezar un viaje o entregar se confirma deslizando: un toque sin querer no
// cambia nada. En la compu (mouse) sigue siendo un botón.
const c = require("./comun.cjs");

const EMPRESA = "00000000-0000-4000-8000-000000000001";
const V = c.sql(`insert into public.viajes (empresa_id, fecha_salida, origen, destino, estado, notas)
  values ('${EMPRESA}', '${c.hoyAR}', 'Buenos Aires', 'Rosario', 'programado', 'Prueba deslizar') returning id`).split("\n")[0];
const estado = () => c.sql(`select estado from public.viajes where id = '${V}'`);

(async () => {
  const navegador = await c.abrirNavegador();
  const cel = await c.nuevaPagina(navegador);
  await c.entrar(cel, "dueno@demo.com");
  await cel.goto(`${c.APP}/viajes/${V}`);
  await c.texto(cel);
  const seccion = cel.locator("section[aria-label='Acción principal']");
  const manija = seccion.locator("button[aria-label*='Empezó el viaje']").locator("visible=true");
  c.ok((await manija.count()) === 1 && (await seccion.locator("button[type=submit]:has-text('Empezó el viaje')").locator("visible=true").count()) === 0,
    "En el celular, \"Empezó el viaje\" es un deslizable (sin botón para tocar)");
  await cel.screenshot({ path: `${c.CAPTURAS}/deslizar-1.png` });

  // Un toque: no confirma y explica el gesto
  await manija.click();
  await cel.waitForTimeout(800);
  c.ok(estado() === "programado" && (await c.texto(cel)).includes("Deslizá la flecha hasta el final"), "Un toque no cambia nada y explica cómo confirmar");

  // Medio recorrido: vuelve al principio sin confirmar
  const m = await manija.boundingBox();
  const pista = await manija.locator("xpath=..").boundingBox();
  await cel.mouse.move(m.x + m.width / 2, m.y + m.height / 2);
  await cel.mouse.down();
  await cel.mouse.move(pista.x + pista.width / 2, m.y + m.height / 2, { steps: 6 });
  await cel.mouse.up();
  await cel.waitForTimeout(800);
  const despues = await manija.boundingBox();
  c.ok(estado() === "programado" && Math.abs(despues.x - m.x) < 2, "Soltar a mitad de camino no confirma y la flecha vuelve");

  // Recorrido completo: confirma
  await Promise.all([cel.waitForURL(/estado=en_viaje/), c.deslizar(cel, "Empezó el viaje", seccion)]);
  c.ok(estado() === "en_viaje", "Deslizar hasta el final empieza el viaje");
  c.ok(await c.sinScrollHorizontal(cel), "Sin scroll horizontal a 375 px");

  // Compu: botón común
  const pc = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(pc, "dueno@demo.com");
  await pc.goto(`${c.APP}/viajes/${V}`);
  await c.texto(pc);
  await pc.click("summary:has-text('Otras opciones')");
  const boton = pc.locator("button[type=submit]:has-text('Marcar entregado sin firma')").locator("visible=true");
  c.ok((await boton.count()) === 1 && (await pc.locator("button[aria-label$='para confirmar']").locator("visible=true").count()) === 0, "En la compu es un botón común, sin deslizable");

  c.ok([cel, pc].every((p) => p.errores.length === 0), "Sin errores de JavaScript");
  await navegador.close();
  c.terminar();
})();
