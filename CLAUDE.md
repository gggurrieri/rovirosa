# TrakRoad · Sistema de gestión para transportistas de autos

Este archivo le da contexto a Claude Code. Leelo completo antes de cada tarea.
La especificación funcional completa está en `docs/especificacion.md`.

## Qué es

**TrakRoad** es el nombre del producto (en la interfaz, títulos, íconos y mensajes). Rovirosa es el primer cliente: su nombre aparece solo como nombre de empresa (dato), nunca como nombre de la herramienta.

Sistema para Rovirosa, una transportista de autos de alto valor (carrera, 0 km, colección; hasta USD 250.000) de José C. Paz, Buenos Aires. Tiene 2 camiones mosquito (8 a 9 autos cada uno), 1 Volkswagen Amarok con carro (1 auto), 2 choferes empleados, y el dueño (Rodrigo) maneja la camioneta. Hace unos 15 viajes por mes por Argentina y países limítrofes.

Rovirosa es el primer cliente (design partner). Dirección de producción: `https://trakroad.com.ar` (dominio propio; `trakroad.netlify.app` redirige ahí con un 301 en `netlify.toml`). Las passkeys quedan atadas al dominio, así que no se cambia sin planificar: quien cambia de dirección tiene que volver a crear su Face ID. La marca TrakRoad está pendiente de verificación en el INPI. El objetivo final es venderlo a otras transportistas, por eso es **multi-empresa desde el día 1**.

## Objetivos de negocio

Todo lo que se construye tiene que servir a los dos objetivos.

**1. Para el producto: una herramienta escalable y comercializable.**
- **Multi-empresa real**: toda tabla nueva lleva `empresa_id`, RLS y pruebas de aislamiento entre empresas usando ids reales (no buscados con RLS, que los oculta).
- **Configurable, no a medida**: nada de "lo de Rodrigo" en el código. Tarifas, unidades, reglas y plazos son datos que cada empresa carga.
- **Calidad automática**: las pruebas viven en el repo y corren solas en cada pull request (GitHub Actions). Un cambio que rompe algo no se une.
- **Costos que escalan**: hoy planes gratis. Con el primer cliente que pague, Supabase pasa al plan pago (el gratis pausa el proyecto tras 7 días sin uso).

**2. Para el cliente: gestionar simple, bajar costos y subir ganancias.**
- **Que no se escape plata**: cobros, vencidos, recordatorios. Mostrar cuánto se **recuperó** (métrica norte).
- **Bajar costos**: gastos y consumo (después del piloto).
- **Ganancia real**: márgenes recién cuando haya gastos cargados; nunca mostrar un número engañoso.
- **Simple**: cada pantalla se mide en toques y segundos.

## Problema que resuelve, en orden de prioridad

1. **Viajes que no se cobran**: hoy los pagos no se registran (un cliente avisó solo que debía un viaje de hace mes y medio).
2. **Gastos de choferes sin control**: combustible, peajes y viáticos (después del piloto).
3. **Pedidos y cambios desordenados** por WhatsApp.
4. **Sin pruebas del estado del auto** al retirar y entregar (constancia con firma antes de la demo; fotos guiadas después del piloto).

## Usuarios

- **Rodrigo (dueño)**: poco amigo de la tecnología. Usa el **celular** para consultar resultados y viajes, y para acciones rápidas (comienzo y fin de viaje). La carga la hace el administrativo. Si algo le lleva más de 30 segundos, deja de usarlo. **La adopción es el riesgo número uno del proyecto.**
- **Administrativo**: gestiona desde la **computadora**: carga y edita viajes, registra cobros con su comprobante, controla con grillas y filtros.
- **Choferes**: no tienen usuario. Reciben un **link del viaje sin login** (entregas con firma y gastos con foto del ticket), válido solo para ese viaje, que no muestra precios ni cobros. La app completa del chofer viene después del piloto.
- **Clientes** (con los primeros ingresos): link de seguimiento sin login.

## Stack

- **Next.js** (App Router) + **TypeScript** + **Tailwind CSS**. Una sola app web, instalable como PWA más adelante.
- **Supabase**: Postgres, Auth (email y contraseña, y llaves de acceso con Face ID o huella), Storage. Cliente con `@supabase/ssr`; en el navegador solo para las llaves (`lib/supabase/navegador.ts`, anon key).
- **Hosting: Netlify** (su plan gratis permite uso comercial; el plan gratis de Vercel no).
- **Validación**: Zod. **Tests**: Vitest para la lógica de plata.
- **Presupuesto cero**: solo planes gratis. No agregar servicios pagos (mapas, SMS, WhatsApp API, IA) sin preguntar.

## Reglas de la casa (no negociables)

1. **Dos puestos de trabajo.** El administrativo gestiona desde la computadora (grillas, filtros, formularios anchos). Rodrigo consulta y hace acciones rápidas desde el celular (resultados, viajes en curso, comienzo y fin de viaje), con botones grandes y pocos toques. Una sola web *responsive*: toda pantalla se prueba a 375 px y a 1280 px. Los permisos van por rol, nunca por dispositivo.
2. **Todo en español rioplatense** en la interfaz ("cargá", "guardá"). Formato argentino: `$ 1.250.000`, `23/11/2026`. Usar `Intl.NumberFormat('es-AR')` y zona horaria `America/Argentina/Buenos_Aires`.
3. **La plata en centavos, como enteros** (`bigint` en la base, `number` entero en TS). Nunca floats para plata. Convertir solo al mostrar.
4. **Multi-empresa**: toda tabla tiene `empresa_id` y Row Level Security. La app nunca filtra por empresa "a mano": lo hace la base. El `empresa_id` se completa solo con `mi_empresa()` por defecto.
5. **Nada se borra.** No hay `DELETE`. Los pagos se anulan con motivo (`anulado_en`, `anulado_motivo`). Todo cambio queda en `auditoria`.
6. **El precio y el cobro van por ítem (auto), no por viaje.** Un viaje puede llevar autos de varios clientes. Saldo de un ítem = precio − pagos aplicados (vista `v_items_saldo`).
7. **Un pago puede cubrir varios ítems y un ítem cobrarse en varios pagos** (`aplicaciones_pago`). Lo que no se aplica queda como saldo a favor del cliente. Las reglas las hace cumplir la base con triggers: no se puede cobrar más que el precio ni aplicar más que el pago.
8. **Nunca usar la service role key en el navegador.** Solo la anon key en el cliente; RLS hace el resto. Única excepción en el servidor: `lib/supabase/servicio.ts` (con `server-only`) para Storage de las fotos de los autos, siempre después de que la base valida el link.
9. **Datos personales**: de quien recibe un auto se guarda nombre y número de DNI, sin foto del documento (Ley 25.326).

## Base de datos

- Migraciones en `supabase/migrations/`. La primera (`20261124000000_esquema_fase1.sql`) tiene todo lo de la fase 1.
- Datos de prueba ficticios en `supabase/seed.sql` (empresa "Rovirosa (demo)", 12 viajes, 22 autos, 15 pagos).
- `test/pruebas_rls.sql` prueba seguridad y reglas de cobro contra un Postgres local (con `test/stub_supabase.sql`).
- Cambios de esquema: **siempre en una migración nueva**, nunca editando una ya aplicada.

Tablas de la fase 1: `empresas`, `perfiles` (usuario → empresa y rol), `clientes`, `vehiculos`, `choferes`, `unidades`, `tarifas`, `tarifas_consumo`, `viajes`, `items_viaje`, `pagos`, `aplicaciones_pago`, `bloqueos_disponibilidad`, `auditoria`. Vista: `v_items_saldo`.

Después: `links_entrega`, `constancias` y `constancia_items` (entrega con firma), `gastos` y `gastos_fotos` (gastos de viaje: se escriben solo con funciones; la foto del ticket va en la base porque el chofer no tiene usuario para subir a Storage), `controles_mantenimiento`, `mantenimientos` y `mantenimientos_fotos` (plan y registros por unidad, solo con funciones), `registros_auto` y `fotos_auto` (retiro y entrega de cada auto con hora, ubicación y fotos; los archivos van a Storage `fotos-autos` y los sube el servidor con la clave de servicio, solo con funciones que validan el link) y `cotizaciones` (pesos por unidad de moneda extranjera; los gastos guardan moneda, monto original y cotización).

`vehiculos.dominio` (patente) y `vehiculos.vin` (N.º de chasis; en la interfaz nunca "VIN") se guardan normalizados (mayúsculas, solo A-Z y 0-9, con CHECK de largo) y `vehiculos` está en la auditoría.

Estados de viaje: `programado → en_retiro → en_viaje → entregado → cerrado`, más `reprogramado` y `cancelado`.
Estados de cobro de un ítem (calculados): `pendiente → parcial → pagado`, y `vencido` si pasaron más de `empresas.dias_vencimiento` días desde la entrega sin cobrar todo.

## Prioridades (reemplazan las fases)

Lógica: primero recuperar plata, después controlar gastos, después automatizar y al final diferenciarse para vender.

1. **Antes de la demo — hecho (Rodrigo ya vio la demo y le gustó):** viajes, clientes, cobros con conciliación, cobranza con un toque por WhatsApp (recordatorios escalonados a los 7 y 15 días y aviso al dueño a los 30), calendario, tablero, inicio de sesión con Face ID (passkeys, bloqueo por inactividad configurable por empresa y rol) y constancia de entrega con firma (link sin login para el chofer).
2. **Ahora, con el piloto en marcha:** control de gastos y combustible por chofer (hecho por entregas: A carga y revisión de gastos, B combustible esperado contra real y C ganancia real por viaje), mantenimiento con avisos de service y vencimientos (hecho, con gastos en moneda extranjera), fotos guiadas y ubicación al confirmar retiro y entrega (hecho). Pedidos de Rodrigo (responde mensajes mientras maneja), en este orden: buscar por patente o N.º de chasis (entrega 1), constancia al cliente por WhatsApp y mail, link de seguimiento del cliente (solo sus autos, estado y fecha estimada, sin precios) y próximas salidas con lugares libres (el cliente pide lugar y Rodrigo aprueba; sin direcciones exactas ni horario, solo ciudad y día).
3. **Con los primeros ingresos:** asistente por WhatsApp con IA, mapa y retornos vacíos.
4. **Para escalar:** pasaporte del auto, reseñas de clientes, detección de daños con IA y bolsa de cargas.

**No construir nada de los puntos 3 y 4 hasta que el piloto muestre que se usa** (viajes cargados, cobros registrados, plata recuperada).

Modelo comercial (para tenerlo en cuenta en el diseño, no se construye antes de la demo): prueba gratis de 30 días o 10 viajes, lo que pase después; luego suscripción mensual por unidad (camión USD 25 a 30; camioneta con carro, la mitad). Si no paga, la cuenta queda en solo lectura, aplicado en la base (RLS), y nunca se borran datos.

## Equipo de agentes

Subagentes en `.claude/agents/`: `arquitecto`, `disenador`, `desarrollador`, `qa`, `seguridad`. Flujo de cada historia: Arquitecto (si toca la base) → Diseño → Desarrollo → QA → Seguridad → revisión de Gabi y publicación. Arquitecto, Diseño, QA y Seguridad no modifican código. Un hallazgo crítico de Seguridad frena la publicación.

Skill de diseño **Impeccable** (v4.9.1, Apache 2.0) en `.claude/skills/impeccable`, sin hooks y con la telemetría apagada (`.impeccable/config.json`). **No aplicarlo a toda la app**: primero se prueba en una pantalla, Gabi la aprueba y recién después se extiende. Para cambiar de versión, copiar una etiqueta `skill-v*` con al menos dos semanas de publicada.

Skill **supabase-postgres-best-practices** (oficial de Supabase, v1.6.0, MIT) en `.claude/skills/supabase-postgres-best-practices`: reglas de Postgres (índices, RLS, bloqueos, tipos de datos) para cuando se toca la base. Es una guía: si choca con estas reglas, ganan estas (ver su `ORIGEN.md`). No se suma ninguna skill de terceros sin leerla completa y fijar la versión; nunca instalar skills sola ni "cuando se traba".

## Cómo trabajar

- Una funcionalidad por pedido, con su criterio de aceptación. Antes de programar algo grande, proponé un plan y esperá el OK.
- Tests primero para la lógica de plata (saldos, pagos parciales, aplicación de pagos, formato de montos).
- Componentes simples y legibles. Preferir server components y server actions; poco estado en el cliente.
- **Colores con tokens, no fijos.** Usar los colores con nombre de `app/globals.css` (`bg-superficie`, `text-tinta`, `text-tinta-3`, `bg-primario`, `border-borde`, etc.), no `bg-white`, `text-slate-900` ni otros colores fijos. Si falta un color, se agrega como token en `globals.css`. Código nuevo, siempre con tokens; en cada PR que toque una pantalla, pasar a tokens los colores fijos de esa pantalla (de a poco, sin un PR aparte). Así el modo oscuro y la marca de cada transportista se resuelven cambiando la paleta en un solo lugar. Excepciones: PDFs, la firma del chofer y los colores de los gráficos (validados para daltonismo).
- Al terminar cada tarea: correr `npm run lint`, `npm run build` y los tests, y decir cómo probarlo desde el celular.
- Si algo de la especificación no está claro o choca con estas reglas, preguntá antes de inventar.
