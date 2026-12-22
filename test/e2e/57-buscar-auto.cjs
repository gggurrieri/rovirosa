// Buscar un auto por patente o N.º de chasis: cargarlos al crear un viaje, agregarlos desde el
// detalle a un auto que no tenía (con aviso de repetido y borrado), buscar por patente parcial y
// por los últimos 6 del chasis, ver el viaje y la constancia (chasis tapado), estado vacío y
// búsqueda corta; corregir con constancia firmada (pide motivo, queda en el historial), auto
// cambiado mientras se editaba, y patente ya cargada al agregar un auto (usar ese auto).
// En el celular (375 px) y en la computadora (1280 px), sin scroll horizontal. Nunca dice «VIN».
const c = require("./comun.cjs");

const V12 = c.sql("select id from public.viajes where empresa_id = '00000000-0000-4000-8000-000000000001' and numero = 12");
// Dos autos del viaje #12 (en viaje), sin patente: al primero se le carga y tiene constancia
const [ITEM, NOMBRE, VEHICULO] = c.sql(`select id || '|' || vehiculo || '|' || (select vehiculo_id from items_viaje where id = s.id) from v_items_saldo s
  where viaje_id = '${V12}' and not exists (select 1 from items_viaje i join vehiculos v on v.id = i.vehiculo_id where i.id = s.id and v.dominio is not null)
  order by cliente_nombre, id limit 1`).split("|");
// Cómo avisa la patente repetida del primero si se escribe en un auto de Juan Pérez
const [DUENO1, AUTO1] = c.sql(`select c.nombre || '|' || v.marca || ' ' || v.modelo from vehiculos v join clientes c on c.id = v.cliente_id where v.id = '${VEHICULO}'`).split("|");
const NOMBRE2 = c.sql(`select vehiculo from v_items_saldo where viaje_id = '${V12}' and id <> '${ITEM}' order by cliente_nombre, id limit 1`);
// Constancia de entrega del primero (como si la hubiera firmado el chofer)
c.sql(`with co as (
  insert into constancias (empresa_id, viaje_id, cliente_id, receptor_nombre, receptor_dni, firma, fecha, registrado_por, token, token_vence)
  select empresa_id, viaje_id, cliente_id, 'Ana Gómez', '27888999', 'data:image/png;base64,' || repeat('A', 300), hoy_ar(),
         'aaaaaaaa-0000-4000-8000-000000000001', repeat('c', 64), hoy_ar() + 90
  from items_viaje where id = '${ITEM}' returning id, empresa_id)
  insert into constancia_items (constancia_id, item_id, empresa_id) select id, '${ITEM}', empresa_id from co`);
const CONSTANCIA = c.sql(`select numero from constancias where token = repeat('c', 64)`);

(async () => {
  const navegador = await c.abrirNavegador();
  const cel = await c.nuevaPagina(navegador);
  await c.entrar(cel, "dueno@demo.com");

  // 1. Nuevo viaje: patente y chasis debajo de marca y modelo (uno de los dos es obligatorio: 58-identificacion)
  await cel.goto(`${c.APP}/viajes/nuevo`);
  await c.texto(cel);
  await cel.click("button:has-text('Buenos Aires → Rosario')");
  await cel.locator("input[type=date]").first().fill(c.dias(4));
  await cel.click("button:has-text('Mosquito 1')");
  await cel.fill("input[aria-label='Cliente del auto 1']", "juan");
  await cel.click("button:has-text('Juan Pérez')");
  await cel.fill("input[aria-label='Marca del auto 1']", "Audi");
  await cel.fill("input[aria-label='Modelo del auto 1']", "A4");
  const patente = cel.locator("input[aria-label='Patente del auto 1']");
  c.ok((await patente.getAttribute("placeholder")) === "AB 123 CD", "Patente: campo debajo de marca y modelo, con ejemplo «AB 123 CD»");
  c.ok((await cel.locator("input[aria-label='N.º de chasis del auto 1']").count()) === 1, "N.º de chasis: campo al lado de la patente");
  await patente.fill("XYZ9999");
  let t = await c.texto(cel);
  c.ok(t.includes("No parece una patente argentina. Si es de otro país, dejala así."), "Patente rara: aviso suave");
  c.ok(t.includes("Sin patente (0 km): cargá el N.º de chasis."), "Ayuda debajo de Patente: «Sin patente (0 km): cargá el N.º de chasis.»");
  await patente.fill("a 123 bcd");
  c.ok(!(await c.texto(cel)).includes("No parece una patente argentina"), "Patente de moto (A 123 BCD): sin aviso");
  c.ok(await cel.locator("button[type=submit]").isEnabled(), "El aviso no bloquea el guardado");
  await patente.fill("ab-987 cd");
  await cel.fill("input[aria-label='N.º de chasis del auto 1']", "wauzzz8k9ba123456");
  t = await c.texto(cel);
  c.ok(!t.includes("No parece una patente argentina"), "Con formato argentino, sin aviso");
  c.ok(!/\bVIN\b/.test(t), "Nuevo viaje no dice VIN");
  c.ok(await c.sinScrollHorizontal(cel), "Nuevo viaje con patente y chasis, sin scroll horizontal a 375 px");
  await cel.screenshot({ path: `${c.CAPTURAS}/buscar-1-nuevo-viaje.png`, fullPage: true });
  await Promise.all([cel.waitForURL(/\/viajes\/[0-9a-f-]{36}\?creado=1/), cel.click("button[type=submit]")]);
  const viaje = cel.url().match(/viajes\/([0-9a-f-]{36})/)[1];
  const guardado = c.sql(`select v.dominio || ' ' || v.vin from items_viaje i join vehiculos v on v.id = i.vehiculo_id where i.viaje_id = '${viaje}'`);
  c.ok(guardado === "AB987CD WAUZZZ8K9BA123456", `Se guardaron normalizados (${guardado})`);
  t = await c.texto(cel);
  c.ok(t.includes("Patente AB 987 CD · Chasis WAUZZZ8K9BA123456"), "El detalle muestra la patente con espacios y el chasis");

  // 2. Detalle del viaje #12: agregar patente y chasis a un auto que no tenía
  await cel.goto(`${c.APP}/viajes/${V12}`);
  await c.texto(cel);
  await cel.click(`button[aria-label='Cargar patente o chasis de ${NOMBRE}']`);
  await cel.fill(`input[aria-label='Patente del auto ${NOMBRE}']`, "ac 111 bb");
  await cel.fill(`input[aria-label='N.º de chasis del auto ${NOMBRE}']`, "1HGCM82633A004352");
  c.ok(await c.sinScrollHorizontal(cel), "Formulario en línea abierto, sin scroll horizontal a 375 px");
  await cel.screenshot({ path: `${c.CAPTURAS}/buscar-2-detalle-form.png`, fullPage: true });
  await cel.click("form:has(input[name=vehiculo_id]) button[type=submit]");
  await cel.waitForSelector("text=Patente AC 111 BB · Chasis 1HGCM82633A004352");
  c.ok(c.sql(`select dominio || ' ' || vin from vehiculos where id = '${VEHICULO}'`) === "AC111BB 1HGCM82633A004352", "Desde el detalle se guardan normalizados");
  c.ok(c.sql(`select count(*) from auditoria where tabla = 'vehiculos' and registro_id = '${VEHICULO}' and despues ->> 'dominio' = 'AC111BB'`) === "1", "El cambio queda en la auditoría");

  // Repetido: la patente del Audi en otro auto avisa sin bloquear; después se borra con el campo vacío
  await cel.click(`button[aria-label='Cargar patente o chasis de ${NOMBRE2}']`);
  await cel.fill(`input[aria-label='Patente del auto ${NOMBRE2}']`, "AB987CD");
  await cel.click("form:has(input[name=vehiculo_id]) button[type=submit]");
  await cel.waitForSelector("[role=status]:has-text('Ojo: esta patente ya está cargada en Audi A4 de Juan Pérez')");
  c.ok(true, "Patente repetida: «Ojo: esta patente ya está cargada en Audi A4 de Juan Pérez…» sin bloquear");
  await cel.click(`button[aria-label='Editar patente o chasis de ${NOMBRE2}']`);
  await cel.fill(`input[aria-label='Patente del auto ${NOMBRE2}']`, "");
  await cel.click("form:has(input[name=vehiculo_id]) button[type=submit]");
  await cel.waitForSelector(`button[aria-label='Cargar patente o chasis de ${NOMBRE2}']`);
  c.ok(c.sql(`select count(*) from v_items_saldo s join items_viaje i on i.id = s.id join vehiculos v on v.id = i.vehiculo_id where s.viaje_id = '${V12}' and v.dominio = 'AB987CD'`) === "0", "Vaciar el campo borra la patente mal cargada");

  // 3. Celular: buscar desde Viajes por patente parcial
  await cel.goto(`${c.APP}/viajes`);
  await c.texto(cel);
  await cel.fill("input[aria-label='Buscar por patente, chasis o código de viaje']", "987");
  await Promise.all([cel.waitForURL(/\/buscar\?q=987/), cel.press("input[aria-label='Buscar por patente, chasis o código de viaje']", "Enter")]);
  t = await c.texto(cel);
  c.ok(t.includes("Audi A4 · AB 987 CD") && t.includes("N.º de chasis WAUZZZ8K9BA123456"), "Por patente parcial encuentra el auto, con la patente con espacios");
  c.ok(/Juan Pérez/.test(t) && (await cel.locator("main a[href^='/clientes/']").count()) >= 1, "Muestra el cliente con link a su ficha");
  c.ok(/V-\d{4} · \d\d\/\d\d\/\d{4}/.test(t) && t.includes("Buenos Aires → Rosario") && t.includes("Programado"), "Cada viaje con número, fecha, origen → destino y estado");
  c.ok(!/\bVIN\b/.test(t), "La búsqueda no dice VIN");
  c.ok(await c.sinScrollHorizontal(cel), "Resultados sin scroll horizontal a 375 px");
  await cel.screenshot({ path: `${c.CAPTURAS}/buscar-3-resultados-cel.png`, fullPage: true });
  await Promise.all([cel.waitForURL(new RegExp(`/viajes/${viaje}$`)), cel.click("main a:has-text('Ver viaje')")]);
  c.ok(true, "«Ver viaje» lleva al detalle");

  // 4. Por los últimos 6 del chasis: el auto del viaje #12 con su constancia
  await cel.goto(`${c.APP}/buscar?q=004352`);
  t = await c.texto(cel);
  c.ok(t.includes("AC 111 BB") && t.includes("V-0012") && t.includes("Ver constancia"), "Por los últimos 6 del chasis encuentra el auto del viaje V-0012, con su constancia");
  await Promise.all([
    cel.waitForURL(new RegExp(`/viajes/${V12}/constancias/${CONSTANCIA}$`)),
    cel.click("main a:has-text('Ver constancia')"),
  ]);
  t = await c.texto(cel);
  c.ok(t.includes("patente AC 111 BB, N.º de chasis …004352") && !/\bVIN\b/.test(t), "La constancia dice «N.º de chasis» (nunca VIN), tapado: «…004352»");
  c.ok(!t.includes("1HGCM82633A004352"), "La constancia no muestra el chasis completo");

  // 4b. Con constancia firmada, cambiar la patente pide motivo y queda en el historial
  await cel.goto(`${c.APP}/viajes/${V12}`);
  await c.texto(cel);
  await cel.click(`button[aria-label='Editar patente o chasis de ${NOMBRE}']`);
  await cel.fill(`input[aria-label='Patente del auto ${NOMBRE}']`, "AC 111 BC");
  await cel.click("form:has(input[name=vehiculo_id]) button[type=submit]");
  await cel.waitForSelector("text=Escribí el motivo: este auto ya tiene una constancia firmada.");
  c.ok(c.sql(`select dominio from vehiculos where id = '${VEHICULO}'`) === "AC111BB", "Sin motivo no se cambia la patente de un auto con constancia firmada");
  await cel.fill(`input[aria-label='Motivo del cambio de patente o chasis de ${NOMBRE}']`, "Estaba mal tipeada");
  c.ok(await c.sinScrollHorizontal(cel), "Con el campo de motivo, sin scroll horizontal a 375 px");
  await cel.screenshot({ path: `${c.CAPTURAS}/buscar-5-motivo.png`, fullPage: true });
  await cel.click("form:has(input[name=vehiculo_id]) button[type=submit]");
  await cel.waitForSelector("text=Patente AC 111 BC · Chasis 1HGCM82633A004352");
  c.ok(c.sql(`select vin from vehiculos where id = '${VEHICULO}'`) === "1HGCM82633A004352", "Con motivo se cambia solo la patente (el chasis no se tocó)");
  const historial = (await cel.locator("details:has-text('Historial de cambios')").textContent()) ?? "";
  c.ok(historial.includes("Patente del ") && historial.includes("AC 111 BB → AC 111 BC") && historial.includes("Estaba mal tipeada"), "El historial del viaje muestra el cambio de patente con el motivo");

  // 4c. Si otro cambió el auto mientras se editaba, no se pisa
  await cel.click(`button[aria-label='Editar patente o chasis de ${NOMBRE}']`);
  await cel.fill(`input[aria-label='N.º de chasis del auto ${NOMBRE}']`, "");
  c.sql(`select set_config('rovirosa.motivo', 'otro', false); update vehiculos set dominio = 'AC111BD' where id = '${VEHICULO}'`);
  await cel.click("form:has(input[name=vehiculo_id]) button[type=submit]");
  await cel.waitForSelector("text=El auto cambió mientras lo editabas. Recargá la página.");
  c.ok(c.sql(`select dominio || ' ' || vin from vehiculos where id = '${VEHICULO}'`) === "AC111BD 1HGCM82633A004352", "Auto cambiado mientras se editaba: se avisa y no se pisa");
  c.sql(`select set_config('rovirosa.motivo', 'vuelve', false); update vehiculos set dominio = 'AC111BB' where id = '${VEHICULO}'`);

  // 5. Estado vacío y búsqueda corta
  await cel.goto(`${c.APP}/buscar?q=ZZZ999`);
  t = await c.texto(cel);
  c.ok(t.includes("No encontramos ningún auto con «ZZZ999».") && t.includes("Los autos cargados antes de esta versión no tienen patente"), "Estado vacío con la explicación");
  await cel.goto(`${c.APP}/buscar?q=a-`);
  t = await c.texto(cel);
  c.ok(t.includes("Escribí al menos 2 letras o números."), "Menos de 2 letras o números: mensaje claro");
  await cel.goto(`${c.APP}/buscar?q=ab987cd`);
  t = await c.texto(cel);
  c.ok(t.includes("1 auto") && !t.includes("mostramos los primeros"), "Con pocos resultados no dice «mostramos los primeros»");
  c.ok(await c.sinScrollHorizontal(cel), "Sin scroll horizontal a 375 px");

  // 6. Computadora: acceso en el menú lateral, búsqueda y Editar viaje → agregar auto con patente
  const pc = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(pc, "dueno@demo.com");
  await pc.goto(`${c.APP}/viajes`);
  await c.texto(pc);
  c.ok(!(await pc.locator("input[aria-label='Buscar por patente, chasis o código de viaje']").isVisible()), "En la compu el campo de Viajes no se repite (está en el menú)");
  await Promise.all([pc.waitForURL(/\/buscar$/), pc.click("[data-menu-lateral] a:has-text('Buscar')")]);
  await pc.fill("#buscar-auto", "ab987");
  await Promise.all([pc.waitForURL(/\/buscar\?q=ab987/), pc.click("main button:has-text('Buscar')")]);
  t = await c.texto(pc);
  c.ok(t.includes("Audi A4 · AB 987 CD"), "A 1280 px busca desde el menú lateral");
  c.ok(await c.sinScrollHorizontal(pc), "Sin scroll horizontal a 1280 px");
  await pc.screenshot({ path: `${c.CAPTURAS}/buscar-4-resultados-pc.png`, fullPage: true });

  await pc.goto(`${c.APP}/viajes/${viaje}/editar`);
  await c.texto(pc);
  await pc.click("button:has-text('+ Agregar otro auto')");
  await pc.fill("input[aria-label='Cliente del auto 2']", "juan");
  await pc.click("button:has-text('Juan Pérez')");
  c.ok((await pc.locator("button[aria-pressed]:has-text('Audi A4 · AB 987 CD')").count()) === 1, "Los autos del cliente muestran la patente: «Audi A4 · AB 987 CD»");
  // Patente de otro cliente: aviso, no bloqueo
  await pc.fill("input[aria-label='Patente del auto 2']", "AC 111 BB");
  await pc.press("input[aria-label='Patente del auto 2']", "Tab");
  const avisoOtro = DUENO1 === "Juan Pérez" ? `Este auto ya viajó con vos: ${AUTO1} · AC 111 BB` : `Ojo: esta patente ya está cargada en ${AUTO1} de ${DUENO1}`;
  await pc.waitForSelector(`[role=status]:has-text("${avisoOtro}")`);
  c.ok(true, `Patente ya cargada al escribirla: «${avisoOtro}»`);
  // Del mismo cliente: «Usar ese auto» elige el chip y la patente queda como texto
  await pc.fill("input[aria-label='Patente del auto 2']", "ab 987 cd");
  await pc.press("input[aria-label='Patente del auto 2']", "Tab");
  await pc.waitForSelector("[role=status]:has-text('Este auto ya viajó con vos: Audi A4 · AB 987 CD')");
  await pc.click("button:has-text('Usar ese auto')");
  c.ok((await pc.locator("button[aria-pressed=true]:has-text('Audi A4 · AB 987 CD')").count()) === 1, "«Usar ese auto» elige ese auto");
  c.ok((await pc.locator("input[aria-label='Patente del auto 2']").count()) === 0 && (await pc.locator("input[aria-label='N.º de chasis del auto 2']").count()) === 0,
    "Auto ya cargado con patente y chasis: se ven como texto, sin campos");
  // Vuelve a «auto nuevo» y carga otro
  await pc.click("button[aria-pressed=true]:has-text('Audi A4 · AB 987 CD')");
  await pc.fill("input[aria-label='Marca del auto 2']", "BMW");
  await pc.fill("input[aria-label='Modelo del auto 2']", "X5");
  await pc.fill("input[aria-label='Patente del auto 2']", "AD 222 CC");
  await pc.fill("input[aria-label='Precio del auto 2']", "100.000");
  c.ok(await c.sinScrollHorizontal(pc), "Editar viaje con patente, sin scroll horizontal a 1280 px");
  await Promise.all([pc.waitForURL(new RegExp(`/viajes/${viaje}(\\?|$)`)), pc.click("button[type=submit]")]);
  c.ok(c.sql(`select v.dominio from items_viaje i join vehiculos v on v.id = i.vehiculo_id where i.viaje_id = '${viaje}' and v.modelo = 'X5'`) === "AD222CC", "Editar viaje → agregar auto guarda la patente");
  t = await c.texto(pc);
  c.ok(t.includes("Patente AD 222 CC"), "El detalle a 1280 px muestra la patente nueva");
  c.ok(await c.sinScrollHorizontal(pc), "Detalle sin scroll horizontal a 1280 px");

  c.ok(cel.errores.length === 0 && pc.errores.length === 0, `Sin errores de JavaScript ${[...cel.errores, ...pc.errores].join(" ")}`);
  await navegador.close();
  c.terminar();
})();
