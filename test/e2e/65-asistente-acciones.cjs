// Asistente con IA, paso 1 de acciones (API simulada): «Arrancó el V-…» arma una propuesta que la
// persona confirma con un toque; nada cambia hasta el toque; «Deshacer» la vuelve atrás; «No» no
// cambia nada; «entregué» manda al viaje; sin código y con dos viajes al mismo lugar, pregunta cuál.
// Todo queda medido en propuestas_ia y el backoffice lo muestra (sin contar a soporte).
const c = require("./comun.cjs");
const GABI = "aaaaaaaa-0000-4000-8000-000000000001"; // soporte en las pruebas (y dueña de Rovirosa demo)
const ADMIN = "aaaaaaaa-0000-4000-8000-000000000005";
const EMPRESA = "00000000-0000-4000-8000-000000000001";
const V1 = "dddddddd-0000-4000-8000-000000000001";
const V2 = "dddddddd-0000-4000-8000-000000000002";
const V3 = "dddddddd-0000-4000-8000-000000000003";

async function preguntar(donde, texto) {
  await donde.getByLabel("¿Qué querés saber?").fill(texto);
  await donde.getByRole("button", { name: "Enviar" }).click();
  await donde.getByText("Buscando en tus viajes y cobros").waitFor({ state: "detached", timeout: 15000 });
  const r = donde.getByRole("region", { name: "Respuesta" }).last();
  return { r, t: (await r.innerText()).replace(/\s+/g, " ") };
}
async function abrirPanel(page) {
  await page.goto(`${c.APP}/`);
  await c.texto(page);
  await page.getByRole("button", { name: "Preguntale a TrakRoad", exact: true }).click();
  const panel = page.getByRole("dialog", { name: "Preguntale a TrakRoad" });
  await panel.waitFor();
  return panel;
}
const estado = (id) => c.sql(`select estado from public.viajes where id = '${id}'`);
const ultimaPropuesta = () => c.sql(`select resultado || '|' || desde || '|' || hacia from public.propuestas_ia order by id desc limit 1`);
const codigo = (id) => `V-${c.sql(`select lpad(numero::text, 4, '0') from public.viajes where id = '${id}'`)}`;

(async () => {
  c.sql(`insert into public.admins_plataforma (user_id) values ('${GABI}')`);
  c.sql(`insert into auth.users values ('${ADMIN}', 'oficina@demo.com')`);
  c.sql(`insert into public.perfiles values ('${ADMIN}', '${EMPRESA}', 'Oficina demo', 'administrativo', now())`);
  c.sql(`insert into public.funciones_empresa (empresa_id, funcion, activa, cambiado_por) values ('${EMPRESA}', 'asistente_beta', true, '${GABI}')`);
  c.sql(`insert into public.asistente_empresa (empresa_id, modo, tope_diario, cambiado_por) values ('${EMPRESA}', 'ia', 50, '${GABI}')`);
  c.sql(`insert into public.viajes (id, empresa_id, fecha_salida, origen, destino, estado) values
    ('${V1}', '${EMPRESA}', current_date, 'Pilar', 'Bariloche', 'programado'),
    ('${V2}', '${EMPRESA}', current_date, 'Pilar', 'Ushuaia', 'programado'),
    ('${V3}', '${EMPRESA}', current_date + 1, 'Escobar', 'Ushuaia', 'programado')`);
  const cod1 = codigo(V1);
  const navegador = await c.abrirNavegador();

  // 1. La oficina (celular): «Arrancó el V-…» → propuesta; nada cambió todavía
  const oficina = await c.nuevaPagina(navegador);
  await c.entrar(oficina, "oficina@demo.com");
  let panel = await abrirPanel(oficina);
  let { r, t } = await preguntar(panel, `Arrancó el ${cod1}`);
  c.ok(t.includes(`¿Paso el ${cod1} a «En viaje»?`) && t.includes("Pilar → Bariloche") && t.includes("Programado a En viaje"), `Propone el cambio con el viaje y los estados (${t})`);
  c.ok(estado(V1) === "programado" && ultimaPropuesta() === "propuesta|programado|en_viaje", "Hasta el toque no cambia nada; la propuesta queda registrada");
  c.ok((await r.getByRole("button", { name: "Confirmar" }).boundingBox()).height >= 52, "«Confirmar» es el botón grande de acción");
  await c.sinScrollHorizontal(oficina);
  await oficina.screenshot({ path: `${c.CAPTURAS}/65-propuesta-375.png` });

  // 2. Confirmar: cambia el viaje (con auditoría) y ofrece Deshacer
  await r.getByRole("button", { name: "Confirmar" }).click();
  await r.getByText(`Listo: el ${cod1} pasó a En viaje. Podés deshacerlo durante 15 minutos.`).waitFor();
  c.ok(estado(V1) === "en_viaje" && ultimaPropuesta().startsWith("confirmada|"), "Confirmado: el viaje pasó a en viaje y la propuesta quedó confirmada");
  c.ok(c.sql(`select count(*) from public.auditoria where tabla = 'viajes' and registro_id = '${V1}' and despues ->> 'estado' = 'en_viaje'`) === "1", "El cambio queda en la auditoría");
  c.ok((await r.getByRole("link", { name: `Ver el ${cod1}` }).count()) === 1, "Trae el link al viaje");
  await oficina.screenshot({ path: `${c.CAPTURAS}/65-confirmada-375.png` });

  // 3. Deshacer: vuelve a programado
  await r.getByRole("button", { name: "Deshacer" }).click();
  await r.getByText("Lo dejé como estaba: Programado.").waitFor();
  c.ok(estado(V1) === "programado" && ultimaPropuesta().startsWith("deshecha|"), "Deshecho: volvió a programado y quedó medido");

  // 4. «No»: no cambia nada y queda como descartada
  ({ r } = await preguntar(panel, `Estoy retirando los autos del ${cod1}`));
  await r.getByRole("button", { name: "No, dejalo como está" }).click();
  await r.getByText("Listo, no cambié nada.").waitFor();
  c.ok(estado(V1) === "programado" && ultimaPropuesta() === "descartada|programado|en_retiro", "«No»: sigue programado y la propuesta quedó descartada");

  // 5. El viaje cambió entre la propuesta y el toque: lo avisa y no toca nada
  ({ r } = await preguntar(panel, `Arrancó el ${cod1}`));
  c.sql(`update public.viajes set estado = 'en_retiro' where id = '${V1}'`);
  await r.getByRole("button", { name: "Confirmar" }).click();
  await r.getByText("El viaje cambió mientras lo mirabas").waitFor();
  c.ok(estado(V1) === "en_retiro" && ultimaPropuesta().startsWith("error|"), "Con el viaje cambiado no se pisa nada y queda medido como error");
  t = (await r.innerText()).replace(/\s+/g, " ");
  c.ok(!t.includes("Recargá") && (await r.getByRole("alert").count()) === 1, `El error se anuncia y no pide recargar (que borraría el chat) (${t})`);

  // 6. «Entregué»: no se confirma desde el chat, lleva al viaje
  c.sql(`update public.viajes set estado = 'en_viaje' where id = '${V1}'`);
  ({ r, t } = await preguntar(panel, `Entregué el ${cod1}`));
  c.ok(t.includes("se marca desde el viaje") && (await r.getByRole("button", { name: "Confirmar" }).count()) === 0, `Entregado: sin «Confirmar», manda al viaje (${t})`);
  c.ok((await r.getByRole("link", { name: `Ir al ${cod1}` }).count()) === 1 && estado(V1) === "en_viaje", "Con el link «Ir al viaje» y sin cambios");

  // 7. Sin código y con dos viajes al mismo destino: pregunta cuál
  ({ r, t } = await preguntar(panel, "Arrancó el viaje a Ushuaia"));
  c.ok(t.includes("Hay 2 viajes «Ushuaia»") && t.includes(codigo(V2)) && t.includes(codigo(V3)) && (await r.getByRole("button", { name: "Confirmar" }).count()) === 0, `Dos viajes: pregunta cuál, sin propuesta (${t})`);
  c.ok(estado(V2) === "programado" && estado(V3) === "programado", "No tocó ninguno");
  // Un botón por viaje repite el pedido con el código
  await r.getByRole("button", { name: `Arrancó el ${codigo(V3)}` }).click();
  await panel.getByText("Buscando en tus viajes y cobros").waitFor({ state: "detached", timeout: 15000 });
  t = (await panel.getByRole("region", { name: "Respuesta" }).last().innerText()).replace(/\s+/g, " ");
  c.ok(t.includes(`¿Paso el ${codigo(V3)} a «En viaje»?`), `El botón trae la tarjeta del viaje elegido (${t})`);

  // 8. El dueño en la computadora (es soporte: no cuenta en las métricas)
  const dueno = await c.nuevaPagina(navegador, { ancho: 1280 });
  await c.entrar(dueno, "dueno@demo.com");
  panel = await abrirPanel(dueno);
  ({ r, t } = await preguntar(panel, `Salió el ${codigo(V2)}`));
  await r.getByRole("button", { name: "Confirmar" }).click();
  await r.getByText(`pasó a En viaje`).waitFor();
  c.ok(estado(V2) === "en_viaje", "El dueño confirma desde la computadora");
  await dueno.screenshot({ path: `${c.CAPTURAS}/65-confirmada-1280.png` });

  // 9. Backoffice: cuenta las propuestas por resultado, sin las de soporte
  await c.entrarConFaceID(dueno);
  await dueno.goto(`${c.APP}/plataforma?vista=asistente&empresa=${EMPRESA}`);
  const bloque = dueno.getByRole("region", { name: "Asistente con IA" });
  t = (await bloque.innerText()).replace(/\s+/g, " ");
  c.ok(t.includes("Cambios de estado propuestos") && t.includes("Confirmadas y deshechas") && t.includes("Descartadas") && t.includes("Fallaron al confirmar"), `Backoffice con las propuestas por resultado (${t.slice(0, 400)})`);
  c.ok(t.includes("4 cambios propuestos, 1 confirmado (1 deshecho)"), `Por empresa, sin las del dueño-soporte (${t.slice(0, 400)})`);
  c.ok(c.sql(`select count(*) from information_schema.columns where table_name = 'propuestas_ia' and column_name ~ 'texto|pregunta'`) === "0", "propuestas_ia no guarda texto");

  await navegador.close();
  c.terminar();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
