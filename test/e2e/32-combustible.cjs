// Combustible esperado contra real: el dueño carga cuánto gasta cada unidad, el viaje compara
// los litros de los tickets contra lo esperado, Gastos resume por unidad y por chofer, y en
// Inicio le avisa al dueño cuando la misma unidad gasta de más en 2 viajes seguidos.
const c = require("./comun.cjs");

const EMPRESA = "00000000-0000-4000-8000-000000000001";
const DUENO = "aaaaaaaa-0000-4000-8000-000000000001";
c.sql(`insert into auth.users (id, email) values ('aaaaaaaa-0000-4000-8000-0000000000a5', 'administra@demo.com') on conflict do nothing`);
c.sql(`insert into public.perfiles (user_id, empresa_id, nombre, rol) values
  ('aaaaaaaa-0000-4000-8000-0000000000a5', '${EMPRESA}', 'Administrativo demo', 'administrativo') on conflict do nothing`);

const CORDOBA = c.sql(`select id from public.tarifas where origen = 'Buenos Aires' and destino = 'Córdoba'`);
const MOSQUITO = c.sql(`select id from public.unidades where nombre = 'Mosquito 1'`);
const CHOFER = c.sql(`select id from public.choferes where nombre = 'Chofer A'`);

/** Un viaje a Córdoba en Mosquito 1 con una carga de combustible de `litros`. */
function viajeConCarga(dias, estado, litros) {
  const id = c.sql(`insert into public.viajes (empresa_id, fecha_salida, origen, destino, tarifa_id, unidad_id, chofer_id, estado)
    values ('${EMPRESA}', '${c.dias(dias)}', 'Buenos Aires', 'Córdoba', '${CORDOBA}', '${MOSQUITO}', '${CHOFER}', '${estado}') returning id`).split("\n")[0];
  c.sql(`insert into public.gastos (id, empresa_id, viaje_id, unidad_id, chofer_id, tipo, fecha, monto_centavos, litros, km_tablero, registrado_por)
    values (gen_random_uuid(), '${EMPRESA}', '${id}', '${MOSQUITO}', '${CHOFER}', 'combustible', '${c.dias(dias)}', ${litros * 100000}, ${litros}, ${200000 + (30 + dias) * 200}, '${DUENO}')`);
  return { id, numero: c.sql(`select numero from public.viajes where id = '${id}'`) };
}

(async () => {
  const navegador = await c.abrirNavegador();

  // 1. El dueño carga el consumo en la compu: 33 L/100 km y 470 L ida y vuelta a Córdoba
  const pc = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(pc, "dueno@demo.com");
  await pc.goto(`${c.APP}/configuracion`);
  await Promise.all([pc.waitForURL(/combustible$/), pc.locator("a[href='/configuracion/combustible']").click()]);
  await pc.getByLabel("Litros cada 100 km de Mosquito 1").fill("33,5");
  const ruta = pc.getByLabel("Litros ida y vuelta de Buenos Aires a Córdoba en Mosquito 1");
  c.ok((await ruta.inputValue()) === "462", "La pantalla muestra lo ya cargado para la ruta (462 L)");
  await ruta.fill("470");
  await pc.getByLabel("Litros ida y vuelta de Buenos Aires a Rosario en Mosquito 1").fill("");
  await pc.screenshot({ path: `${c.CAPTURAS}/combustible-1-config.png`, fullPage: true });
  await Promise.all([pc.waitForURL(/guardado=1/), pc.locator("button:has-text('Guardar consumo')").click()]);
  c.ok(
    c.sql(`select litros_cada_100km from public.unidades where id = '${MOSQUITO}'`) === "33.5" &&
      c.sql(`select litros_esperados from public.tarifas_consumo where tarifa_id = '${CORDOBA}' and unidad_id = '${MOSQUITO}'`) === "470.0" &&
      c.sql(`select coalesce(litros_esperados::text, 'vacío') from public.tarifas_consumo tc join public.tarifas t on t.id = tc.tarifa_id where t.destino = 'Rosario' and tc.unidad_id = '${MOSQUITO}'`) === "vacío",
    "Guardar consumo: 33,5 L/100 km para la unidad, 470 L para la ruta, y lo vaciado queda sin dato",
  );

  // 2. Un número mal escrito no se guarda
  await pc.getByLabel("Litros cada 100 km de Mosquito 1").fill("mucho");
  await pc.locator("button:has-text('Guardar consumo')").click();
  await pc.locator("[role=alert]:has-text('no es un número de litros')").waitFor();
  c.ok(c.sql(`select litros_cada_100km from public.unidades where id = '${MOSQUITO}'`) === "33.5", "Un consumo mal escrito avisa y no cambia nada");

  // 3. Dos viajes terminados con 600 L (esperado 470: +28%) y uno en curso
  const v1 = viajeConCarga(-12, "cerrado", 600);
  const v2 = viajeConCarga(-6, "entregado", 600);
  const enCurso = viajeConCarga(-1, "en_viaje", 150);

  await pc.goto(`${c.APP}/viajes/${v2.id}`);
  let tarjeta = await pc.locator("section[aria-label='Combustible del viaje']").innerText();
  c.ok(
    tarjeta.includes("470 L") && tarjeta.includes("600 L") && tarjeta.includes("+28%") && tarjeta.includes("Mucho más de lo esperado"),
    "El viaje terminado compara: esperado 470 L, cargado 600 L, +28% en rojo",
  );
  await pc.goto(`${c.APP}/viajes/${enCurso.id}`);
  tarjeta = await pc.locator("section[aria-label='Combustible del viaje']").innerText();
  c.ok(tarjeta.includes("150 L cargados") && !tarjeta.includes("%"), "El viaje en curso muestra lo cargado sin porcentaje (falta la vuelta)");

  // 4. Gastos: resumen por unidad y por chofer, con el desvío y el consumo medido con el tablero
  await pc.goto(`${c.APP}/gastos?desde=${c.dias(-30)}&hasta=${c.hoyAR}`);
  const porUnidad = await pc.locator("section[aria-label='⛽ Combustible por unidad']").innerText();
  c.ok(porUnidad.includes("Mosquito 1") && porUnidad.includes("+28%") && porUnidad.includes("L/100 km medidos"), "Gastos: combustible por unidad con el desvío (+28%) y los L/100 km medidos con el tablero");
  c.ok((await pc.locator("section[aria-label='⛽ Combustible por chofer']").innerText()).includes("Chofer A"), "Gastos: combustible por chofer");
  await pc.screenshot({ path: `${c.CAPTURAS}/combustible-2-gastos.png`, fullPage: true });

  // 5. Rodrigo en el celular: el aviso en Inicio, con un toque al último viaje
  const cel = await c.nuevaPagina(navegador);
  await c.entrar(cel, "dueno@demo.com");
  await cel.goto(`${c.APP}/`);
  const aviso = cel.locator("section[aria-label='Avisos de combustible']");
  const tAviso = await aviso.innerText();
  c.ok(tAviso.includes("Mosquito 1 · Chofer A") && tAviso.includes(`${c.codigo(v2.numero)} (+28%)`) && tAviso.includes(`${c.codigo(v1.numero)} (+28%)`), "Inicio: \"Combustible de más\" con la unidad, el chofer y los 2 viajes");
  c.ok(await c.sinScrollHorizontal(cel), "Inicio con el aviso, sin scroll horizontal a 375 px");
  await aviso.waitFor();
  await cel.waitForTimeout(300);
  await cel.screenshot({ path: `${c.CAPTURAS}/combustible-3-inicio.png`, fullPage: true });
  await Promise.all([cel.waitForURL(new RegExp(`/viajes/${v2.id}$`)), aviso.locator("a").first().click()]);
  c.ok((await cel.locator("section[aria-label='Combustible del viaje']").innerText()).includes("+28%"), "Un toque lleva al último viaje con el desvío");
  await cel.screenshot({ path: `${c.CAPTURAS}/combustible-4-viaje.png`, fullPage: true });
  c.ok(await c.sinScrollHorizontal(cel), "Viaje con la tarjeta de combustible, sin scroll horizontal a 375 px");

  // 6. La configuración del combustible en el celular, sin scroll horizontal
  await cel.goto(`${c.APP}/configuracion/combustible`);
  await cel.getByLabel("Litros cada 100 km de Mosquito 1").waitFor();
  c.ok(await c.sinScrollHorizontal(cel), "Configuración → Combustible sin scroll horizontal a 375 px");

  // 7. Un viaje nuevo en verde corta la racha: ya no hay aviso
  viajeConCarga(-2, "entregado", 480);
  await cel.goto(`${c.APP}/`);
  await c.texto(cel);
  c.ok((await cel.locator("section[aria-label='Avisos de combustible']").count()) === 0, "Si el último viaje vuelve a estar en verde, el aviso desaparece");

  // 8. El administrativo no recibe el aviso (es para el dueño) pero ve el combustible del viaje
  const admin = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(admin, "administra@demo.com");
  await admin.goto(`${c.APP}/viajes/${v2.id}`);
  tarjeta = await admin.locator("section[aria-label='Combustible del viaje']").innerText();
  c.ok(tarjeta.includes("+28%"), "El administrativo ve el combustible del viaje");

  c.ok(pc.errores.length === 0 && cel.errores.length === 0 && admin.errores.length === 0, `Sin errores de JavaScript ${[...pc.errores, ...cel.errores, ...admin.errores].join(" | ")}`);
  await navegador.close();
  c.terminar();
})();
