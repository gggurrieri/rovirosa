# TrakRoad · Sistema de gestión para transportistas de autos

Primer cliente: Rovirosa (José C. Paz). El repositorio y el sitio de Netlify conservan el nombre `rovirosa`.

App web (Next.js + Supabase) para registrar viajes y cobros, pensada para usar desde el celular.

## Correr la app en local

Necesitás **Node.js 22** (LTS) y el proyecto de Supabase ya creado y cargado (ver "Primeros pasos" más abajo).

1. Instalar dependencias:

   ```bash
   npm install
   ```

2. Crear el archivo de variables a partir del ejemplo:

   ```bash
   cp .env.example .env.local
   ```

3. Completar `.env.local` con la **URL del proyecto** y la **anon key** (Supabase → Project Settings → API). Nunca la service role key.

4. Levantar la app:

   ```bash
   npm run dev
   ```

5. Abrir http://localhost:3000 y entrar con tu usuario.

### Probarla desde el celular en la misma red wifi

```bash
npm run dev -- --hostname 0.0.0.0
```

Después abrí en el celular `http://IP-DE-TU-COMPU:3000`.

### Comandos

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | App en modo desarrollo |
| `npm run build` | Compila para producción |
| `npm run lint` | Revisa el estilo y errores comunes del código |
| `npm test` | Corre los tests (formato de plata y fechas, cálculos del tablero) |

### Estructura

| Carpeta | Qué hay |
| --- | --- |
| `app/login/`, `app/registro/` | Entrar, salir y crear el usuario de una persona invitada |
| `app/(app)/` | Pantallas con sesión: Inicio, Viajes, Cobros, Más |
| `components/` | Piezas de interfaz reutilizables (barra inferior, tarjetas, montos) |
| `lib/formato.ts` | Plata en centavos → `$ 1.250.000`, fechas → `23/11/2026` |
| `lib/tablero.ts` | Cálculos de saldos (funciones puras, con tests) |
| `lib/cobros.ts` | Montos escritos a mano, sugerencia de aplicación de pagos y validaciones (con tests) |
| `lib/viajes.ts` | Estados del viaje, armado antes de guardar y avisos de disponibilidad (con tests) |
| `lib/grilla.ts` | Filtros de la grilla en la URL, orden y exportación CSV para Excel (con tests) |
| `lib/edicion.ts` | Qué se puede editar de un viaje según su estado y armado de los cambios (con tests) |
| `lib/historial.ts` | Historial de cambios de un viaje en frases, desde la auditoría (con tests) |
| `lib/entregas.ts` | Avance de entregas por auto, fecha de entrega y textos de cancelar con anticipo (con tests) |
| `lib/metricas.ts`, `components/graficos/` | Escalas, montos cortos y gráficos de la pantalla Métricas (HTML y SVG propios, sin librerías) |
| `lib/recordatorio.ts` | Mensaje de recordatorio de cobro, número de WhatsApp en formato internacional y posibles clientes duplicados (con tests) |
| `lib/configuracion.ts` | Lectura del CSV de tarifas que guarda Excel (con tests) |
| `lib/calendario.ts` | Rango de 2 semanas o mes, barras en carriles, choques y estado de cada unidad por día (con tests) |
| `lib/ics.ts` | Calendario iCal para suscribirse desde Google, iPhone u Outlook, y link "Agregar a Google Calendar" (con tests) |
| `lib/distancias.ts` | Km por ruta entre dos lugares con OpenRouteService (perfil camión) y link a Google Maps (con tests) |
| `lib/usuarios.ts` | Estados de las invitaciones y mensaje para mandar por WhatsApp (con tests) |
| `lib/datos*.ts` | Consultas a Supabase (generales, cobros y viajes) |
| `lib/supabase/` | Clientes de Supabase y refresco de sesión |
| `lib/guardia.ts` | La guardia: sin sesión → `/login`, pase vencido → "Renovando…", bloqueada → Face ID. Va en **cada** pantalla, acción y descarga privada (lo controla `lib/guardia.test.ts`) |
| `proxy.ts` | Solo limita el tamaño de lo que se manda al link del chofer (en Next.js 16 el "middleware" se llama "proxy") |

## Publicar en Netlify

1. En Netlify: **Add new site → Import an existing project** y elegí el repositorio `rovirosa` de GitHub.
2. Netlify lee `netlify.toml` (comando `npm run build`, Node 22). No hace falta tocar nada más.
3. En **Site configuration → Environment variables** cargá `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
   Para las fotos del auto, además `SUPABASE_SERVICE_ROLE_KEY` (Supabase → Project Settings → API Keys → la clave secreta). Es secreta: sin `NEXT_PUBLIC_`, marcada como **secret** en Netlify y nunca en el chat ni en el repo. Sin ella el link del chofer sigue andando, sin fotos.
4. **Deploy**. Abrí la URL que te da Netlify desde el celular.

## Backups y Supabase activo

Un backup semanal encriptado y una consulta cada 3 días para que el plan gratis no pause el proyecto, con tareas automáticas de GitHub. Configuración (dos secrets, una sola vez) y cómo restaurar: [docs/backups.md](docs/backups.md).

## Km automáticos en tarifas (opcional)

En **Configuración → Tarifas**, el botón **📍 Calcular km** busca el origen y el destino y completa los km por ruta (perfil camión), con [OpenRouteService](https://openrouteservice.org) (servidor `api.heigit.org`) y datos de OpenStreetMap. Plan gratis: 2.000 rutas por día. La consulta la hace el servidor: la clave nunca llega al navegador, y solo se mandan nombres de lugares.

1. Creá una cuenta gratis en openrouteservice.org y copiá la **Basic Key** (plan *Standard*).
2. En Netlify: **Site configuration → Environment variables → Add a variable**: `ORS_API_KEY` = la clave. Sin `NEXT_PUBLIC_`: es secreta.
3. **Deploys → Trigger deploy** para que tome la variable.

Mientras escribís Origen o Destino aparecen **sugerencias**: primero los lugares ya usados en tus tarifas (al instante) y después los de OpenRouteService (desde la tercera letra, medio segundo después de dejar de tipear, sin repetir búsquedas). Elegir una sugerencia guarda su ubicación, así "Calcular km" no la vuelve a buscar. El autocompletado tiene su propio cupo diario (más chico que el de rutas): si se agota, simplemente no aparecen sugerencias.

Sin la clave, el botón no aparece y queda el link **Ver en Google Maps** para cargar los km a mano. Antes de vender TrakRoad a otras transportistas, confirmá con OpenRouteService que el plan gratis admite uso comercial.

## App instalable

Desde el celular: **Más → Instalá la app** (Android: un botón; iPhone: Compartir → Agregar a inicio). Los íconos salen de `scripts/generar-iconos.mjs`. El service worker (`public/sw.js`) solo muestra "Sin conexión" cuando no hay señal: no guarda datos.

## Seguridad

- **Cada empresa ve solo lo suyo**: todas las tablas tienen RLS y las vistas usan los permisos de quien consulta (`security_invoker`). Las pruebas SQL lo verifican con ids reales de otra empresa.
- **Nada se borra** y todo cambio queda en `auditoria`. Ni el dueño puede borrar pagos.
- Las funciones con permisos elevados (`security definer`) controlan el rol adentro y tienen `search_path` fijo.
- El navegador solo usa la clave pública de Supabase; la de OpenRouteService y la conexión de los backups viven en Netlify y GitHub como secretos.
- **Clave de servicio de Supabase** (`SUPABASE_SERVICE_ROLE_KEY`): solo en el servidor y para una sola cosa, subir y bajar las fotos de los autos (el chofer no tiene usuario). Vive en `lib/supabase/servicio.ts`, que importa `server-only` (si un archivo del navegador lo importa, la compilación falla) y no expone el cliente. Antes de usarla, la base valida el link del chofer y decide la ruta (`preparar_foto_link`); la foto cuenta recién cuando la base ve el archivo (`confirmar_foto_link`).
- Encabezados de seguridad en todas las respuestas (`next.config.ts`): sin marcos de otros sitios, sin cámara, micrófono ni ubicación. Excepción: el link del chofer puede pedir la ubicación (al confirmar retiro o entrega).
- En Supabase conviene: **Authentication → Providers → Email → contraseña mínima de 8** y "Confirm email" activado.
- **Librerías**: la CI corta si alguna librería que se publica tiene una falla de seguridad alta o crítica conocida (`npm audit`). Dependabot (`.github/dependabot.yml`) abre cada lunes los PR con actualizaciones; las chicas llegan juntas en uno solo. Si la CI falla por `npm audit`, la solución es actualizar esa librería (normalmente unir el PR de Dependabot).
- **Claves**: la CI corre Gitleaks sobre toda la historia de commits (el repo es público) y corta si encuentra una clave. Muestra regla, archivo y commit, nunca la clave. Si es real, hay que rotarla en el servicio: borrar el commit no alcanza. Si es un falso positivo, se agrega su «Fingerprint» a `.gitleaksignore`. Las acciones de GitHub van fijadas por SHA (con la versión en un comentario, que Dependabot mantiene) y los workflows solo leen el repo.
- **Cuentas**: lo más importante es la verificación en dos pasos (2FA) en GitHub, Supabase, Netlify y el mail del dueño. Quien entra a esas cuentas controla todo.
- **Face ID y bloqueo por inactividad**: las llaves las verifica Supabase. El bloqueo se aplica en la pantalla y también en el servidor (cookie httpOnly `tr_bloqueo` que revisa `lib/guardia.ts`; vencida, ninguna pantalla manda su contenido y todo va a `/desbloquear`). Agregar una llave pide la contraseña si no te identificaste en los últimos 10 minutos.
- **Exportar todos los datos** (Más → Exportar, solo el dueño): lee con la sesión del dueño (RLS), por páginas y comparando con el conteo, así nunca sale un archivo incompleto. No incluye firmas, tokens ni emails de usuarios; sí nombre y DNI de quienes recibieron autos (el LEEME lo advierte). Cada exportación queda en la auditoría y hay un tope de 10 por hora. Límite conocido: Netlify responde hasta unos 6 MB; con el volumen de Rovirosa alcanza para años, después habrá que generar el ZIP en segundo plano.
- **Riesgos aceptados** (revisados con el agente de Seguridad): el bloqueo es una protección de pantalla y **no reemplaza cerrar sesión**. Con las herramientas de desarrollador de una computadora desbloqueada se puede borrar la cookie del bloqueo (o leer las de la sesión). Además, Supabase no exige identificación reciente para registrar una llave por su API: el pedido de contraseña es de la app. Pendiente de probar contra Supabase real: que `/desbloquear/confirmar` rechace un token renovado sin identificarse de nuevo (el `amr` conserva la hora original).

## Aplicar una migración nueva en Supabase

Cada cambio de base viene en un archivo nuevo dentro de `supabase/migrations/`, y se aplican **en orden** por la fecha del nombre. Nunca se edita una migración que ya corrió.

| Migración | Qué agrega |
| --- | --- |
| `20261124000000_esquema_fase1.sql` | Tablas, seguridad por empresa, reglas de cobro y auditoría |
| `20261125000000_cobros.sql` | Registrar y anular pagos, vistas de pagos, vencido en hora argentina, blindaje entre empresas |
| `20261126000000_viajes.sql` | Cargar viajes (con clientes y autos nuevos), cambiar su estado, blindaje entre empresas en viajes, autos y vehículos |
| `20261127000000_resultados_y_comprobantes.sql` | Resultados del mes (con recuperado), "Empezó el viaje" con un toque, comprobantes en Storage privado por empresa |
| `20261128000000_grilla_viajes.sql` | Búsqueda de viajes para la grilla (filtros, orden, páginas y totales en la base) |
| `20261129000000_editar_viaje_y_usuarios.sql` | Editar viajes (reglas por estado, precio nunca menor a lo cobrado, bloqueo optimista, auditoría con motivo) e invitaciones de usuarios |
| `20261130000000_entrega_y_cancelacion.sql` | Entrega por auto, cancelar con anticipo (seña o a favor del cliente, desaplicando pagos sin borrarlos) y usar el saldo a favor en otros viajes |
| `20261201000000_metricas.sql` | Métricas de cobranza para los gráficos (por mes, antigüedad de la deuda, días de cobro, quién debe más) |
| `20261202000000_clientes_y_recordatorios.sql` | Clientes con saldos (`v_clientes`), recordatorios de cobro por WhatsApp registrados, datos para cobrar de la empresa y avance de entregas en la grilla |
| `20261203000000_configuracion.sql` | Configuración desde la app: tarifas, unidades, choferes y empresa (con sus reglas), importar tarifas, rutas sin duplicados, blindaje y mover un usuario de empresa (solo SQL Editor) |
| `20261204000000_calendario.sql` | Calendario: agenda por rango, bloqueos (service, VTV, francos) que se anulan con motivo y avisan choques |
| `20261205000000_calendario_google.sql` | Calendario en Google: link personal (token) que se puede regenerar; el feed trae fechas, rutas y unidades, nunca precios ni clientes |
| `20261206000000_entrega_por_auto.sql` | "Se entrega en" por auto (viajes que dejan autos en varias ciudades): crear y editar viaje lo guardan, y el recordatorio de cobro dice el destino de cada auto. Solo reemplaza funciones |
| `20261207000000_accesos.sql` | Adopción: un registro por persona y por día en que usó la app (solo lo ve el dueño, en Más → Usuarios). No se puede inventar ni borrar |
| `20261208000000_cobranza_escalonada.sql` | Cobranza escalonada: plazos por empresa (1.º y 2.º recordatorio y aviso para llamar, por defecto 7, 15 y 30 días), mensaje firme para el 2.º, etapa de cada recordatorio y "Ya lo llamé" |
| `20261209000000_bloqueo_inactividad.sql` | Face ID: minutos sin uso antes de volver a pedir Face ID, por empresa y por rol (por defecto 5 el dueño y 30 administración; 0 = nunca). Las llaves las guarda Supabase Auth |
| `20261210000000_constancias.sql` | Constancia de entrega con firma: link secreto para el chofer (vence 3 días después de la llegada, se puede anular), constancias por parada y cliente con nombre, DNI y firma, y link secreto del PDF para el cliente. Sin precios |
| `20261211000000_exportacion.sql` | Exportar todos los datos (solo el dueño): la auditoría deja de guardar tokens y limpia los que tenía, vistas de exportación sin firma, tokens ni emails, y `registrar_exportacion()` (queda en el historial, hasta 10 por hora) |
| `20261212000000_constancias_sin_firma.sql` | La firma de una constancia ya no se puede leer por la API (ni el dueño ni el administrativo): solo la usa el PDF, adentro de su función |
| `20261213000000_fecha_pedida.sql` | Fecha que pidió el cliente y su margen (0 a 30 días) por auto: `crear_viaje` y `editar_viaje` la reciben (en `editar_viaje`, con "pedidos" para corregirla) y la base la valida |
| `20261214000000_configuracion_solo_dueno.sql` | Configuración solo para el dueño (especificación, roles): las funciones de tarifas, unidades, choferes, empresa e importar lo exigen, y RLS no deja escribir esas tablas al administrativo (las sigue leyendo para cargar viajes) |
| `20270116000000_buscar_autos.sql` | Buscar autos por patente o N.º de chasis: `normalizar_identificacion()`, patente y chasis siempre normalizados en `vehiculos` (CHECK de largo), índices por empresa, `vehiculos` entra en la auditoría, `crear_viaje` y `editar_viaje` los reciben, `identificar_auto()` (cargar, corregir o borrar, con aviso de repetidos, motivo si hay constancia firmada y control de cambios simultáneos), `buscar_autos()` (con `hay_mas`) y `auto_del_cliente()` (un auto nuevo con la patente o el chasis de uno del mismo cliente reutiliza ese). Tildes: «Á» pasa a «A» antes de limpiar. La constancia guarda una copia fija de la patente y el chasis al firmar (`constancia_items.dominio_firmado` / `vin_firmado`) y `constancia_publica` muestra el chasis tapado («…» y los últimos 6) |
| `20270117000000_identificacion_obligatoria.sql` | Patente o N.º de chasis obligatorios: `crear_viaje` y `editar_viaje` los piden (o `identificar_despues`, que no se guarda), `registrar_constancia_interna` y el trigger `trg_identificacion_al_entregar` no dejan entregar un auto sin ninguno, `identificar_auto_link()` (el chofer completa solo lo vacío, con `ya_cargado`), `autos_para_entregar` devuelve el chasis tapado e `identificado` (la versión de la app, completo) y `autos_sin_identificar()` para Inicio y el filtro de Viajes |
| `20270118000000_identificacion_ajustes.sql` | Ajustes de QA y Seguridad: `identificar_auto_link` solo escribe en un auto sin patente ni chasis, no compara (no sirve para adivinar un chasis), pide la entrega con firma o las fotos y anota el id del link en la auditoría, sin aviso de repetido; `exigir_identificacion_items()` nombra todos los autos que faltan en `cambiar_estado_viaje` y `entregar_auto`; el trigger de ítems lee el vehículo con `for share`, corre al cambiar `fecha_entrega` o `vehiculo_id` y en INSERT por la API (`session_user` authenticator); `identificar_auto` y el trigger nuevo `trg_proteger_identificacion` en `vehiculos` no dejan sin datos un auto entregado y piden motivo para cambiar un dato con constancia vigente |
| `20270119000000_codigo_viaje_por_empresa.sql` | Código de viaje por empresa (V-0001): `viajes.numero` pasa a ser el número propio de cada empresa (1, 2, 3… sin saltos), renumerado en el orden de carga; el número global de antes queda en `numero_anterior` (solo lectura). `trg_numerar_viaje` asigna `max()+1` con un bloqueo por empresa (`pg_advisory_xact_lock`) e ignora lo que mande el cliente; `trg_proteger_numero_viaje` no deja cambiarlo. `codigo_viaje()`, `crear_viaje` (un choque que no es el id repetido sigue como error), `guardar_unidad` (el aviso nombra el código), `detalle_recibo` (suma `viaje_codigo`) y `buscar_viajes` (reconoce V-12, v12, #12) |
| `20270120000000_constancia_envios.sql` | Constancia al cliente por WhatsApp y mail: `constancia_envios` (cada toque de «Mandar», sin guardar número ni mail de destino; solo con función, RLS y auditoría), `registrar_envio_constancia()` (solo con el link vigente: no renueva un link vencido o anulado; deja el mismo token y lo estira a 90 días, con `for update`; doble toque en 60 s = 1 fila; tope 30 por día), `constancias_sin_mandar()` (Inicio y filtro de Viajes: últimos 15 días y desde la publicación, `constancias_envio_desde()`), `guardar_contacto_cliente()` (solo WhatsApp y mail, sin pisar el resto) y CHECK `not valid` del formato de `clientes.email` |
| `20270121000000_seguimiento_cliente.sql` | Link de seguimiento del cliente (uno por cliente): `seguimiento_links` (sin acceso directo; un vigente por cliente; no se borra ni se des-anula; auditoría sin token), `link_seguimiento()` (crea o estira a hoy + `empresas.seguimiento_vence_dias`, 180; «Link nuevo» con `p_nuevo`; `for update` sobre el cliente), `anular_link_seguimiento()`, `estado_seguimiento()` (sin token), `seguimiento_publico()` (anon; claves `empresa, whatsapp, dias, mas, autos[vehiculo, patente, chasis, estado, salida, llegada, entregado, origen, destino, constancia]`; origen y destino solo la localidad con `localidad_publica()`; patente «…» + últimos 3; constancia solo vigente y ya mandada al cliente; chasis corto con los últimos 3; sin precios, chofer, unidad, código de viaje, direcciones, DNI ni chasis completo; entregados de los últimos `seguimiento_entregados_dias`, 30; tope 200), `empresas.whatsapp_contacto` y `guardar_empresa()` con `p_whatsapp` |
| `20270122000000_proximas_salidas.sql` | Próximas salidas con lugares libres: función `proximas_salidas` en el catálogo (apagada por defecto), `viajes.publicar_salida` (prendido por defecto), `empresas.salidas_horizonte_dias` (14, de 7 a 60) y `guardar_empresa()` con `p_horizonte` (la de 4 parámetros se reemplaza; null no toca el horizonte). Tabla `pedidos_lugar` blindada (sin borrar, transiciones fijas, lo que pidió el cliente no se cambia, auditoría). `localidad_salida()` (ciudad que se publica, más estricta), `salidas_publicas()` y `pedir_lugar()` para anon con el token del seguimiento (clave opaca por salida, textos limpios, doble envío idempotente, límites de 1 por minuto por link, 5 por día por cliente, 3 pendientes, 1 por salida y 100 por día por empresa). Aprobar reserva lugares (sin ítems ni saldos); las reservas se consumen con los autos del mismo cliente y cuentan en los controles de capacidad (triggers en `items_viaje`, `viajes.unidad_id` diferido y `unidades.capacidad_autos`). Funciones de oficina (`aprobar/rechazar/cancelar_pedido_lugar`, `marcar_pedido_cargado`, `publicar_salida`, `lugares_viaje` con lo que ve el cliente, `salidas_vista_cliente`, `pedidos_lugar_oficina`, `deshacer_aprobacion`), viaje cancelado → pedidos cancelados, aviso push `pedido_lugar` (preferencia `pedidos`, de entrada solo el dueño; `preparar_notificaciones` y `datos_notificacion` copiadas completas) |

Para aplicar una (sirve desde el celular):

1. Abrí el archivo en GitHub y tocá **Raw**. Copiá todo el texto.
2. En Supabase: **SQL Editor → New query**, pegá el texto y tocá **Run**.
3. Tiene que decir **Success. No rows returned**. Si da error, no sigas: copiá el mensaje y consultalo.
4. **Primero la migración, después el deploy:** si la app nueva se publica antes de correr la migración, la pantalla Cobros va a fallar porque busca funciones que todavía no existen.

## Sumar usuarios (invitaciones)

El dueño invita desde **Más → Usuarios** (nombre, email y rol) y le manda el link por WhatsApp. La persona entra a `/registro`, crea su usuario con ese email, confirma el mail y, al primer ingreso, la base le asigna la empresa y el rol. Sin invitación, entra pero no ve nada.

Para que funcione, una sola vez en Supabase:

1. **Authentication → Sign In / Providers → Email**: activar **Allow new users to sign up** y dejar **Confirm email** activado.
2. **Authentication → URL Configuration**: en **Site URL** poner la dirección de la app (por ejemplo `https://trakroad.com.ar`) y agregar `https://trakroad.com.ar/**` en **Redirect URLs**.

El envío de mails del plan gratis de Supabase tiene un límite bajo (unos pocos por hora): alcanza para sumar de a una persona.

## Mails de TrakRoad (SMTP propio, una vez)

El servidor de mails que trae Supabase **solo manda a los miembros del equipo del proyecto** y no es para producción: el mail de confirmación de Rodrigo o del administrativo no llegaría. Se usa **Resend** (gratis hasta 3.000 mails por mes y 100 por día), que manda desde el dominio propio (`no-responder@trakroad.com.ar`) y llega mejor a la bandeja de entrada que un Gmail.

1. **Cuenta y dominio**: en resend.com, entrá con la cuenta de Google de TrakRoad → **Domains → Add Domain** → `trakroad.com.ar` (región São Paulo). Resend muestra 3 registros DNS.
2. **Registros DNS** (el dominio usa Netlify DNS): en Netlify → **Domains → trakroad.com.ar → DNS records → Add new record**, uno por uno. En **Name** va solo lo corto (Netlify agrega `.trakroad.com.ar`; si se lo ponés queda duplicado):
   - `TXT` · `resend._domainkey` · el valor `p=…` completo (DKIM: la firma que prueba que el mail es de TrakRoad)
   - `CNAME` · `rsend` y `CNAME` · `send` · los valores que muestra Resend (SPF: los servidores autorizados a mandar por el dominio)
   - Opcional: `TXT` · `_dmarc` · `v=DMARC1; p=none;`
   - Ojo con el TXT: si **Name** queda vacío, se carga en `trakroad.com.ar` y Resend no lo encuentra. Tiene que figurar como `resend._domainkey.trakroad.com.ar`.
   - En Resend: **Verify DNS Records** hasta que el dominio diga **Verified**.
3. **Clave**: Resend → **API Keys → Create API Key**, permiso **Sending access** y dominio `trakroad.com.ar` (si todavía no aparece, «All domains» y se cambia después). Se muestra una sola vez: va directo a Supabase, nunca a un chat.
4. En Supabase: **Authentication → Emails → SMTP Settings** → **Enable custom SMTP**:
   - Sender email: `no-responder@trakroad.com.ar` · Sender name: `TrakRoad`
   - Host: `smtp.resend.com` · Port: `465` · Username: `resend` (literal) · Password: la clave `re_…`
   - Tocá **Save changes** y fijate que el botón quede gris (si sigue verde, algo no se guardó).
5. En **Authentication → Emails → Templates → Confirm signup**: asunto `Confirmá tu usuario de TrakRoad` y como cuerpo el contenido de `supabase/plantillas/confirmar-registro.html`.
6. En **Authentication → Emails → Templates → Reset password**: asunto `Elegí una contraseña nueva para TrakRoad` y como cuerpo el contenido de `supabase/plantillas/recuperar-clave.html` (el link con `token_hash` sirve en cualquier dispositivo; con la plantilla de Supabase solo serviría en el mismo navegador donde se pidió).
7. En **Authentication → URL Configuration**: el Site URL es `https://trakroad.com.ar` y la lista permitida incluye `https://trakroad.com.ar/**` (los links de los mails vuelven a `/auth/confirmar` y `/auth/recuperar`).
8. En **Authentication → Emails → Security notifications** (si está disponible): prendé «Password changed», así cada usuario se entera si alguien cambia su contraseña.
9. Probalo pidiendo «¿Olvidaste tu contraseña?» con tu email y abriendo el link **en otro dispositivo** (el celular si lo pediste en la compu). Los primeros mails de un dominio nuevo pueden caer en Spam o Promociones.

**Si el mail no llega**: la pantalla igual dice «te mandamos el mail» (a propósito: así nadie averigua qué emails tienen usuario). Mirá **Supabase → Logs → Auth** buscando `/recover`: un `535` o `Username and Password not accepted` es la clave o el usuario del SMTP; si el error termina en `gsmtp`, Supabase sigue mandando por Gmail (el Host no se guardó). Desde esta versión, además, **llega un aviso por Telegram** («No salen los mails de acceso») con el primer mail que falla (también si se apaga el SMTP propio), y otro cuando vuelve a salir uno (ver «Salud y rendimiento, con avisos por Telegram»). Necesita `NOTIFICACIONES_SECRETO` en Netlify (el mismo de las notificaciones): sin él no se mide. Límite: Supabase contesta «ok» sin mandar nada cuando el email no tiene usuario, así que un pedido de contraseña con un email mal escrito puede dar el aviso por resuelto; para confirmar, pedí un mail a tu propio email. Un alta con un email que ya tenía usuario no se cuenta.

Con SMTP propio Supabase arranca con un límite de 30 mails por hora para todo el proyecto (se cambia en **Authentication → Rate Limits**). **Bajalo a 4**: Resend gratis manda hasta 100 mails por día, y 4 por hora son 96. Así no se pasa del tope de Resend aunque alguien abuse de «Olvidé mi contraseña» o del alta (cualquiera puede pedirle mails a Supabase directo, sin pasar por TrakRoad, así que el límite real es este). Ese límite cubre todos los mails de acceso (contraseña, alta y confirmación). Después de guardarlo, recargá la página y comprobá que quedó en 4. Si un día hace falta más (por ejemplo, para dar de alta a muchos usuarios juntos), subilo un rato o pasá Resend a un plan pago. Si algún día hay abuso, el paso siguiente es el CAPTCHA de Supabase Auth (Cloudflare Turnstile, gratis); ojo: no es solo prenderlo, la app tiene que mandar el `captchaToken` desde el ingreso, el alta y «Olvidé mi contraseña».

## Gastos de viaje (combustible, peajes, viáticos)

- **El chofer** los carga desde el **link del viaje** (el mismo de las entregas con firma, ahora "Link del chofer (entregas y gastos)"): tipo, monto, fecha, foto del ticket y, si es combustible, litros y km del tablero (opcionales). El link sirve también después de entregar (la vuelta gasta), hasta que vence o el viaje se cierra. Puede anular lo que cargó mal mientras la oficina no lo revisó.
- **La oficina** los ve en **Gastos** (menú lateral; en el celular, desde Más) y en cada viaje: aprueba, observa con una nota o anula con motivo, ve el ticket y exporta a Excel. También carga gastos a mano desde el viaje.
- Avisos: posible duplicado (mismo viaje, tipo, día y monto) y monto inusual (posible cero de más). Si se corta la señal, el gasto queda en el celular y se reintenta sin duplicarse.
- **La foto del ticket** se achica en el celular (JPEG de unos 150 KB) y se guarda en la base (`gastos_fotos`), no en Storage (se hizo antes de habilitar la clave de servicio para las fotos de los autos). Topes del link: 30 gastos por día y 150 por link. Con 15 viajes por mes son unos 20 MB por mes; cuando se pase al plan pago, mover las fotos a Storage.
- Por ahora no calcula cuánto devolverle al chofer (se define con Rodrigo en el piloto).

### Combustible esperado contra real

- **Configuración → Combustible** (solo el dueño): litros **ida y vuelta** por ruta y unidad (lo más preciso), litros cada 100 km por unidad (respaldo para viajes sin ruta o sin litros de esa ruta) y el semáforo (amarillo desde +10 %, rojo desde +20 %, configurable). Vacío = "no lo sé": no se compara.
- **En el viaje**, tarjeta ⛽ Combustible: esperado, cargado con tickets y desvío con color. Se compara recién cuando el viaje está entregado o cerrado (antes falta la vuelta). Si no hay consumo cargado, alguna carga no tiene litros o no hay tickets, lo dice en vez de mostrar un porcentaje. Mucho menos de lo esperado avisa que pueden faltar tickets.
- **En Gastos**: combustible por unidad y por chofer (viajes que salieron en el período), con el peor desvío arriba y los litros cada 100 km medidos con los km del tablero entre cargas (suponiendo tanque lleno).
- **En Inicio, solo el dueño**: "Combustible de más" cuando la misma unidad o el mismo chofer da rojo en sus 2 últimos viajes comparables (uno solo puede ser el tanque lleno del viaje anterior).

### Mantenimiento con avisos

- **Mantenimiento** (menú de la compu; en el celular, en Más), para dueño y administración. Cada unidad muestra sus **km del tablero**: salen solos de los tickets de combustible, la salida y el regreso de los viajes y los mantenimientos; una lectura que baja o que salta más de lo posible (1.500 km por día) no se usa, y **Corregir km** a mano siempre manda.
- **Plan por unidad** (lo arma el dueño): plantillas sugeridas (service cada 20.000 km o 12 meses, o el intervalo de la unidad; RTO/VTV, seguro y habilitación de carga cada 12 meses; cubiertas y frenos por km) y controles libres. Se carga el último hecho antes de usar la app y cuándo avisar. Un control se apaga, no se borra.
- **Registrar** (dueño y administración): qué se hizo (un control o una reparación), fecha, km, costo, taller y foto de la factura. Se anula con motivo. La unidad muestra lo gastado en los últimos 12 meses y el costo por km.
- **En Inicio, solo el dueño**: 🔧 Mantenimiento con lo vencido primero y lo que se acerca; un toque lleva a la unidad.

### Gastos en otra moneda

- **Gastos → Cotizaciones** (dueño y administración): cuántos pesos vale USD, CLP, BRL, UYU, PYG y BOB. Solo las monedas con cotización le aparecen al chofer (sin el valor).
- El chofer (o la oficina) carga el ticket en su moneda; se guarda el monto original, la cotización del día y el equivalente en pesos, que es lo que suman los totales. En la revisión se ve "5.000 CLP × 1,3" y la cotización de cada gasto se puede corregir. El Excel trae las tres columnas.

## Ganancia real por viaje

- **Cuenta:** precio de los autos (o la seña retenida si se canceló) − gastos del viaje (sin anulados) − chofer. Los dólares se pasan a pesos con la cotización de hoy (Gastos → Cotizaciones).
- **Chofer:** Configuración → Empresa → **Pago del chofer** (solo el dueño): no descontar (sueldo fijo, por defecto), monto por viaje, monto por día de viaje (de la salida a la llegada estimada) o porcentaje del precio. Los viajes sin chofer asignado no descuentan.
- **Provisoria:** si el viaje no se entregó, no tiene combustible cargado, tiene gastos sin revisar u observados, o tiene dólares sin cotización. La pantalla dice por qué.
- **Dónde se ve:** tarjeta "Ganancia del viaje" en cada viaje y sección **Ganancia** en Métricas (por mes con el mantenimiento descontado, por unidad y los viajes que menos dejaron).
- **Quién la ve:** el dueño siempre. El administrativo, solo si el dueño prende **Configuración → Empresa → Quién ve la ganancia → El administrativo ve la ganancia** (viene apagado, como pide la especificación). Lo bloquea la base: con el interruptor apagado, `ganancia_viajes()` le devuelve la lista vacía, y el cambio queda en la auditoría. El administrativo sigue viendo precios, cobros y gastos, y sigue cargando los costos fijos: lo que no ve es el número armado de ganancia y margen.
- No mira si ya se cobró (eso es Cobros). Todavía no está en la grilla de Viajes ni en la exportación.

## Recibo de pago en PDF

- **Dónde:** al registrar un pago aparece **Mandar recibo por WhatsApp** (un toque) y **Ver recibo (PDF)**. Los mismos botones están en cada pago de **Cobros**. Solo dueño y administración.
- **Qué dice:** empresa y CUIT, **Recibo N° 0001** (correlativo por empresa), fecha del pago, "Recibimos de X la suma de $ … (pesos … en letras) en efectivo / por transferencia / con cheque", a qué viajes y autos se aplicó, lo que queda a favor y el total. Pesos o dólares.
- **No es factura:** el pie dice "Documento no válido como factura". La factura electrónica sigue saliendo por ARCA.
- **El número** se asigna la primera vez que se manda o se abre (así no quedan huecos) y no cambia nunca: mandarlo otra vez usa el mismo número y el mismo link.
- **Foto fija:** el contenido queda guardado al emitirse; si después se aplica lo que estaba a favor, ese recibo no cambia. De los viajes que todavía no se entregaron no muestra origen ni destino (el link se puede reenviar).
- **Regla nueva en la base:** un pago solo se aplica a autos del mismo cliente (la pantalla ya lo hacía).
- **El cliente** abre el PDF con un link secreto, sin iniciar sesión. Muestra solo lo que el cliente ya sabe (no notas, titular ni datos internos), no se guarda en caché ni lo indexan los buscadores.
- **Sin WhatsApp cargado:** avisa, ofrece **Cargar el WhatsApp** en la ficha del cliente, y el PDF se puede bajar igual para mandarlo por otro lado. No se numera un recibo que no salió.
- **Pago anulado:** ya no ofrece el recibo; si se había mandado, el link sigue abriendo y el PDF sale marcado **ANULADO**.

## Costos fijos mensuales

- **Dónde:** Gastos → **Costos fijos** (también desde Configuración). Dueño y administración.
- **Qué se carga:** seguro, patente, GPS, contador, cochera o lo que sea: nombre, monto, pesos o dólares, **por mes o por año** (el anual se reparte en 12), de una unidad o de toda la empresa, y desde qué mes.
- **Cambiar monto:** el nuevo vale desde el mes que elijas; los meses anteriores quedan como estaban (la base guarda la historia). Si se elige el mismo mes en que empezó, es una corrección.
- **Dar de baja:** cuenta hasta el mes elegido (incluido). **Anular** (cargado por error, con motivo): deja de contar en todos los meses; anular un aumento vuelve al monto anterior. Nada se borra.
- **Métricas → Ganancia:** precio − gastos del viaje − chofer − mantenimiento − **costos fijos del mes**. Cada costo cuenta el mes entero. Los dólares van a la cotización de hoy; sin cotización no se suman y la ganancia queda provisoria. "Por unidad" sigue sin costos fijos.
- No controla si la cuota se pagó (no es "cuentas a pagar").

## Código de viaje (V-0012)

Cada transportista numera sus viajes aparte, desde 1 y sin saltos (migración `20270119000000_codigo_viaje_por_empresa.sql`). En toda la app, los PDFs, los mensajes de WhatsApp, las notificaciones, el calendario (ICS) y los CSV (columna **Código**), el viaje se muestra como **V-0012** (`codigoViaje()` en `lib/formato.ts`; en la base, `codigo_viaje()`). Con más de 4 cifras no se corta: V-10000.

- **Los viajes que ya existían se renumeraron** por empresa, en el orden en que se cargaron. El número de antes queda guardado (`viajes.numero_anterior`): el detalle del viaje lo muestra debajo del título («Antes: #187», solo si cambió) y **Buscar** lo encuentra. Nunca sale en lo público (constancia, recibo, link del chofer, calendario). Avisale a cada transportista antes de publicar: «el viaje #187 ahora es V-0012; Buscar encuentra los dos».
- **Recibos emitidos antes** de la migración: son una copia fija y dicen «Viaje #187» con el número de entonces; se muestran tal cual (leerlos como V-0187 apuntaría a otro viaje). Los nuevos dicen «Viaje V-0012». Las constancias siguen con su numeración (otra historia).
- **El número lo pone la base** (`max()+1` con un bloqueo por empresa): dos cargas a la vez salen seguidas, un viaje que falla no gasta número y nadie lo puede cambiar por la API. Los cancelados conservan el suyo (nada se borra).
- **Publicar:** primero la migración y después la app (la app vieja sigue andando con la base nueva y muestra «#12» con el número nuevo; la app nueva con la base vieja rompe Buscar). Las notificaciones preparadas antes y todavía sin mandar se traducen solas (ver abajo).
- **Límite conocido (riesgo aceptado):** el código es correlativo y lo ven los clientes (constancia, recibo, link del chofer): quien recibe V-0040 y un mes después V-0055 puede calcular cuántos viajes hizo la transportista en ese tiempo. Pasa lo mismo con el N° de recibo. Ya no deja ver nada de otras transportistas, que era la fuga real.
- **Notificaciones sin mandar** al correr la migración: los números guardados en sus datos se traducen al número nuevo; si alguno no se puede traducir, la notificación vence (no se borra).
- **Backups anteriores a esta migración** quedan sin renumerar y no se restauran sobre todas las migraciones (traen la secuencia vieja): el procedimiento está en [docs/backups.md](docs/backups.md#backups-anteriores-al-código-de-viaje-por-empresa-antes-de-la-migración-20270119000000) (restaurar sobre las migraciones anteriores y después correr esta, que renumera).

## Buscar un auto por patente o chasis (o un viaje por su código)

- **Viajes por código:** en el mismo campo, **V-0012**, **v12** o **V-12** buscan el viaje 12; **#12** o **12** buscan además el que antes era el #12 (se muestra «V-0005 · antes #12»), para reconocer un documento viejo. Arriba de los autos aparece la sección **Viaje** con una tarjeta por viaje (código, fecha, origen → destino y estado) que lleva al detalle. RLS filtra por empresa: nunca aparece un viaje de otra transportista. Con «12» se buscan también autos (puede ser el final de un chasis); con «V-» o «#», solo viajes. En la grilla de Viajes, el buscador también reconoce el código (exacto).
- **Dónde:** en la computadora, **Buscar** arriba del menú lateral; en el celular, el campo **Patente, chasis o código** arriba de la lista de Viajes. Las dos llevan a `/buscar?q=…`. Dueño y administración.
- **Cómo busca:** con 2 letras o números, patente o N.º de chasis **exactos** (hay chasis viejos muy cortos); desde 3, además los que contienen lo escrito («987» encuentra AB 987 CD; «392124», el chasis que termina así). Mayúsculas, tildes, espacios, guiones y puntos no importan. Con menos de 2: «Escribí al menos 2 letras o números». Hasta 20 autos, primero el del viaje más reciente; si hay más, lo dice y pide achicar la búsqueda.
- **Qué muestra:** marca, modelo y patente, el cliente (link a su ficha) y todos sus viajes (también entregados, cerrados y cancelados) con código, fecha, origen → destino, estado, link al viaje y **Ver constancia** si tiene una.
- **Cargar los datos:** en **Nuevo viaje** y **Editar viaje → agregar auto**, «Patente» y «N.º de chasis» van debajo de marca y modelo, y **uno de los dos es obligatorio** (ver «Patente o chasis obligatorios», abajo). Se aceptan patentes de autos (AB 123 CD, ABC 123) y de motos (A 123 BCD, 123 ABC); otra solo avisa: «No parece una patente argentina. Si es de otro país, dejala así.». El chasis va de 1 a 25 letras y números.
- **Autos ya cargados:** los botones de los autos del cliente muestran la patente («Chevrolet Camaro · AB 123 CD»). Al elegir uno, lo que ya tiene se ve como texto y lo que le falta se puede completar ahí (nunca se pisa un dato que ya estaba).
- **Patente ya cargada:** al salir del campo Patente o N.º de chasis se consulta si ya existe en la empresa. Del mismo cliente: «Este auto ya viajó con vos: Audi R8 · AB 123 CD» con **Usar ese auto**. De otro cliente: «Ojo: esta patente ya está cargada en Audi R8 de Juan Pérez» (avisa, no bloquea). Aunque no se toque el botón, la base no crea otro auto si el mismo cliente ya tiene uno con esa patente o ese chasis: reutiliza ese y le completa lo que falte.
- **Corregir desde el detalle del viaje:** cada auto tiene **Agregar patente o chasis** (o **Cargar ahora**, si todavía hay que entregarlo) / **Editar** (en cualquier estado del viaje); vaciar un campo borra el dato mal cargado. Solo se manda lo que se tocó: si otra persona cambió el auto mientras tanto, avisa «El auto cambió mientras lo editabas. Recargá la página» y no pisa nada. Si el auto tiene una **constancia firmada**, cambiar o borrar un dato que ya estaba pide **motivo** (completar uno vacío no). Si otro auto de la empresa ya tiene esa patente o chasis, avisa sin bloquear. Todo cambio queda en la auditoría y en el **historial del viaje** («Patente del Audi R8: AB 123 CD → AC 456 DE», con el motivo).
- **Los autos cargados antes de esta versión no tienen patente:** los que ya se entregaron no se piden en ningún lado (queda el enlace discreto para completarlos desde el detalle); los que faltan entregar aparecen en Inicio y en el filtro de Viajes.
- En la interfaz se dice **«N.º de chasis», nunca «VIN»**. En la base la columna sigue llamándose `vehiculos.vin`; en el JSON de las funciones nuevas, `chasis`.
- **La constancia** guarda una **copia fija** de la patente y el N.º de chasis al firmarse: corregirlos después no cambia el documento. Las constancias firmadas antes de esta versión no tienen copia y muestran los datos actuales del auto. El N.º de chasis se muestra **tapado**: «…» y los últimos 6 (en la pantalla, el link público y el PDF, donde sale como «...392124»).

### Patente o chasis obligatorios

Cada auto tiene que tener **patente o N.º de chasis** (uno de los dos alcanza; un 0 km no tiene patente). Lo hace cumplir la base (migración `20270117000000_identificacion_obligatoria.sql`).

- **Al cargar el viaje:** sin patente ni chasis, «Guardar viaje» queda deshabilitado y la barra dice «Falta: Auto 1: cargá la patente o el N.º de chasis, o marcá «Lo completo después».». Con **Lo completo después** (aparece solo con los dos campos vacíos) se guarda igual; esa marca no se guarda en ningún lado: el auto queda «sin patente ni chasis» hasta que se cargue. Al guardar: «1 auto quedó sin patente ni chasis: cargalo antes de entregarlo.».
- **Sin eso no se entrega:** ni con firma ni sin firma. En el detalle, el auto dice «Falta patente o chasis» con **Cargar ahora**, el título «Autos» suma «⚠️ N sin patente ni chasis» (lleva al primero), «Entregado» y «Marcar entregado sin firma» quedan deshabilitados con la lista de los que faltan. La base rechaza la entrega aunque se intente por fuera de la pantalla (`registrar_constancia_interna` y un trigger sobre `items_viaje.fecha_entrega`): «Cargá la patente o el N.º de chasis de Porsche 911 antes de entregarlo».
- **En la ruta (entrega con firma y retiro):** el auto sin datos pide el **N.º de chasis primero** («Lo encontrás en el parabrisas, abajo a la izquierda, o en el marco de la puerta del conductor. Son 17 letras y números.») y la patente si tiene. En la entrega, un auto elegido sin datos bloquea «Guardar entrega»: «Falta el N.º de chasis de {auto}. Cargalo arriba o destildalo para entregar los otros.». El dato se guarda antes de la constancia, así la constancia y su PDF ya salen con él. En el retiro no bloquea: «Si no lo cargás ahora, te lo vamos a pedir en la entrega.».
- **El chofer** (link sin usuario, `identificar_auto_link`, con la entrega con firma prendida) solo puede cargar un auto **sin patente ni chasis**. Si el auto ya tiene alguno, no se escribe nada y la base devuelve lo que hay (tapado) sin decir si coincide con lo que mandó, así el link no sirve para adivinar un chasis; completar el chasis de un auto que ya tiene patente queda para la oficina. Si la oficina lo cargó mientras escribía, ve «La oficina ya había cargado el N.º de chasis …234567. Quedó ese.». Ve el chasis **tapado** (los últimos 6) con «Chequeá que termine igual que la plaquita del auto. ¿No coincide? Avisale a la oficina.»; al chofer no se le avisa si el dato se repite en otro auto (ese aviso, con marca, modelo y cliente, es solo para la oficina). La auditoría guarda «Cargado por el chofer en el link {id del link}». En la app (`/viajes/[id]/entregar`) se ve completo; si el auto ya tenía datos (los cargaron mientras tanto, o es un reintento después de un corte) no se pisa nada y la entrega sigue.
- **Sin firma**, «Marcar entregado (todos)» nombra en un solo mensaje todos los autos que faltan. Un auto con un ítem entregado no puede quedar sin patente ni chasis (corregir el dato sí), y cambiar o borrar un dato de un auto con constancia vigente pide motivo, también por UPDATE directo (trigger en `vehiculos`). Un ítem entregado no puede pasar a otro auto sin datos. Por la API tampoco se puede insertar un ítem ya entregado sin datos (el seed y la demo sí: cargan historia conectados como dueño de la base, no como `authenticator`).
- **Qué cuenta como pendiente:** auto no quitado, sin entregar y en un viaje programado, reprogramado, en retiro o en viaje (`autos_sin_identificar()`). Los entregados sin datos y los de viajes cancelados no cuentan.
- **Inicio** (dueño y administración), al final de «Necesita tu atención»: «3 autos sin patente ni chasis · Sin eso no se puede entregar. · Ver cuáles →», que abre **Viajes** con el filtro **⚠️ Falta patente o chasis** (`/viajes?falta=identificacion`). Cada viaje de la lista lleva «⚠️ 2 sin patente ni chasis» (celular) o «⚠️ 2» en la columna Autos (computadora). Sin ninguno: «Todos los autos tienen patente o chasis.».

**Límites conocidos:**
- La patente o el chasis se guarda **antes** de la constancia y no en la misma transacción: si la constancia falla (sin señal, viaje cerrado en ese momento), el dato queda cargado y el reintento sigue sin pedir nada de nuevo.
- La marca «⚠️ N» de la lista y el filtro **Falta patente o chasis** salen de los primeros 200 viajes con autos pendientes (por fecha de salida); con el filtro, la base trae hasta 5000 viajes y la página se arma en la app.

## Fotos y ubicación al retirar y entregar

- **El chofer**, con su link: en **📸 Retiro**, toca **Retirar** en cada auto y la app lo guía: frente → lateral izquierdo → trasera → lateral derecho → tablero (km y luces de aviso), más daños con una nota. **Frente, trasera y tablero son obligatorias**; los laterales se pueden saltear. Al confirmar se guardan la hora y la ubicación del celular. En **Entregar con firma** saca las mismas fotos antes de la firma.
- **Ubicación**: se pide solo al confirmar. Si no da permiso o no hay GPS, se guarda igual "sin ubicación"; con más de 500 m de error se marca "aproximada". El link avisa para qué se usa (Ley 25.326).
- **Sin señal**: cada foto se achica en el celular (JPEG de 1280 px, unos 150 KB), se guarda en el teléfono y se manda sola al volver la señal (también si se cierra el link). No se duplica.
- **La oficina** ve en cada viaje **Fotos de retiro y entrega**: lado a lado por ángulo, daños con su nota, hora y link a Google Maps. **El cliente** recibe el PDF de la constancia con una página de fotos (hasta 4 MB de fotos; sin la ubicación, porque el link se puede reenviar).
- **Configuración → Empresa** (solo el dueño): prender o apagar las fotos obligatorias. Sin la clave de servicio en Netlify no se puede prender.
- **Dónde se guardan**: Storage, bucket privado `fotos-autos`, una carpeta por empresa. Topes: 1 MB por foto, 12 sin confirmar por auto y 300 por link. Espacio: unas 100 fotos por viaje × 15 viajes ≈ 200 MB por mes; **el plan gratis de Supabase trae 1 GB de Storage**, así que alcanza para unos 4 meses. Pasar al plan pago antes de eso (está previsto con el primer cliente que pague).
- La entrega desde la app (dueño o administración) sigue sin fotos.

## Mandar la constancia al cliente (WhatsApp y mail)

Sin servicio de mail ni API paga: el botón abre WhatsApp o la app de mail del usuario con el mensaje armado, y la persona lo manda desde su número o su casilla.

- **Dónde:** en el ✅ de la entrega hecha desde la app («Mandásela al cliente:», botones de 56 px; 2 toques desde que se guarda la entrega) y en la sección **Entregas con firma** del viaje (`#constancias`), con el estado: «Sin mandar» o «Mandada por WhatsApp · 22/12 14:05 · Rodrigo» (un renglón por canal). Ya mandada, los botones dicen «Mandar de nuevo…».
- **Qué se anota:** el toque. WhatsApp o el mail se abren en el mismo gesto (si no, el navegador lo bloquea) y el envío se anota en paralelo; si no se pudo anotar (sin señal), avisa y el estado queda «Sin mandar». **Compartir el PDF** desde la pantalla de la constancia no cuenta como mandada (lo dice ahí mismo).
- **Mail:** asunto «Constancia de entrega N° 41 · Rovirosa», cuerpo con el link del PDF y hasta cuándo anda (la misma cuenta que hace la base al anotarlo: nunca promete un día de más). En la compu sin app de mail: **Copiar el mail para pegarlo** (destinatario, asunto y cuerpo) y después **Ya la mandé**, que la anota como mandada por mail.
- **Sin WhatsApp ni mail del cliente:** «Cargar WhatsApp o mail del cliente» abre un formulario corto ahí mismo; se guarda en la ficha (solo lo que se cambió; un campo vaciado se borra) y aparece el botón. Un WhatsApp o un mail que no sirven se avisan con «Corregir»; un mail viejo mal cargado frena el guardado hasta corregirlo o borrarlo. El mail sigue una sola regla en la base, la ficha del cliente y la constancia: sin `?`, `&`, `,`, `;`, `:`, `<`, `>`, comillas ni espacios (armarían un mailto: que copia a otro), sin puntos sueltos al borde ni dobles, y dominio con punto.
- **Solo con el link vigente:** con el link vencido o anulado no hay botones; primero «Link nuevo para el cliente». Mandar con el link vigente no lo cambia (no rompe lo ya mandado) y lo estira a 90 días, nunca más de 180 días desde la entrega. Si otro generó un link nuevo mientras la página estaba abierta, no se anota y avisa «Ese link ya no sirve: recargá la página». Al volver de WhatsApp o del mail, la página se actualiza sola una vez.
- **Inicio:** «N constancias sin mandar · Mandar →» para dueño y administración (las firmadas en los últimos 15 días y desde que se publicó esto, para que no salgan todas las viejas). Si son de un solo viaje lleva a sus constancias; si no, a **Viajes** con el filtro «Constancia sin mandar» (`/viajes?falta=constancia`). El aviso **✅ Auto entregado** dice «Mandale la constancia al cliente» y abre las constancias del viaje (de varios viajes, Viajes filtrado); si para cuando sale ya se mandaron todas, no lo pide. Sin permiso, el filtro `falta=constancia` se ignora.
- **El chofer** no ve nada de esto: ni botones ni el contacto del cliente.

## Link de seguimiento del cliente

Un link por cliente, para todos sus viajes: el cliente ve dónde está cada auto sin preguntarle a Rodrigo.

- **Mandarlo:** «📍 Mandar seguimiento» en la ficha del cliente (con el número al que va, o «Sin número cargado: elegí el contacto en WhatsApp») y en el viaje (sección **Seguimiento para los clientes**, un renglón por cliente activo con algún auto de ese viaje que sale en su página; no aparece si el viaje está cancelado o no queda ningún cliente). Un toque: el servidor pide el link a la base y abre WhatsApp con el mensaje armado. Lo pueden mandar el dueño y administración.
- **Qué ve el cliente** (`/seguimiento/<token>`, sin usuario): sus autos **en camino** (por llegada estimada) y los **entregados** de los últimos 30 días (5 a la vista y «Ver N entregados más»), con la patente parcial («Patente …3CD», los últimos 3) o, si no tiene, el chasis parcial («Chasis …392124»; «Chasis …1GT» si tiene 6 o menos), estado (Programado, Lo estamos retirando, En viaje, Nueva fecha, **Demorado** si la llegada estimada ya pasó o si tenía que salir y no salió, Entregado el 23/12), recorrido **solo con localidades** (origen y destino son texto libre: de «Av. del Libertador 15.000, San Isidro» sale «San Isidro»; con 3 o más partes, la penúltima; si lo elegido tiene un número, «A confirmar»; la misma regla en `localidad_publica()` y `lib/seguimiento.ts`) y fechas, y el link a la constancia solo si está vigente y la oficina ya se la mandó a ese cliente. Nunca: precios, cobros, chofer, unidad, código de viaje, direcciones, DNI, la patente ni el chasis completos (lo decide la base, `seguimiento_publico`). Los cancelados no aparecen.
- **Formularios de viaje** (nuevo y editar): debajo de origen y destino, «El cliente ve la ciudad en su link de seguimiento: no cargues direcciones acá.»
- **Contacto:** con **Configuración → Empresa → WhatsApp para que te escriban los clientes**, la página muestra «📲 Escribirle a {empresa}». Sin ese dato no hay botón y el pie dice «Si tenés dudas, comunicate con {empresa}».
- **Vencimiento:** cada envío lo estira a hoy + 180 días (`empresas.seguimiento_vence_dias`, de 7 a 365; sin tope absoluto). **🔄 Link nuevo** (en la ficha, con confirmación) deja el viejo sin andar. Desactivar al cliente pone el link en pausa (reactivado, vuelve a andar; lo dice la ficha). Vencido, anulado, inexistente o cliente desactivado: el mismo «Este link ya no está disponible. Pedile uno nuevo a la transportista que te lo mandó.»
- **Seguridad:** token de 64 hex (unos 244 bits), `no-referrer`, `no-store`, `noindex` (meta y `X-Robots-Tag`), título genérico (WhatsApp lo muestra en el chat). El token no queda en la auditoría.
- **Deuda aceptada:** no hay contador de intentos (igual que constancia, recibo y link del chofer): la RPC se puede llamar directo con la anon key, así que un límite en Next.js no serviría; si aparece tráfico raro en los logs, se frena en el borde (Netlify). La lista tiene tope de 200 autos por cliente (sin paginar). El chasis corto (6 o menos) se muestra con los últimos 3 solo en el seguimiento: la constancia (`constancia_publica`) y el link del chofer todavía muestran los últimos 6, que en un chasis corto es el chasis entero.

## Próximas salidas con lugares libres

El cliente pide lugar desde su link de seguimiento y Rodrigo lo aprueba con un toque. Se prende por empresa en el backoffice (**Próximas salidas**, apagada por defecto).

- **Qué ve el cliente** (sección en `/seguimiento/<token>`): las salidas **de mañana en adelante** dentro del horizonte (**Configuración → Empresa**, 14 días, de 7 a 60), `programado` o `reprogramado`, con unidad, sin la unidad en service ese día, con un destino del que se puede sacar la ciudad y con lugar. La ciudad que se publica sale de `localidad_salida()`, más estricta que la del seguimiento (que no cambia): la misma parte del texto, pero se descarta si tiene dígitos, más de 6 palabras o de 45 caracteres, o palabras como casa, club, country, barrio, lote, galpón, haras, autódromo, estancia, campo, quinta, depósito, taller, concesionaria, calle, avenida, av, ruta, km, predio o «parque industrial». Sin origen: «Hacia {destino}»; sin destino: no se publica y el viaje dice «el destino no parece una ciudad». Solo el día, las ciudades y un chip: «Hay lugar» (3 o más), «Lugar para 2 autos», «Lugar para 1 auto». Nunca la unidad, el chofer, el código de viaje, ids, direcciones, la capacidad ni precios. Arriba, **Tus pedidos de lugar** (Esperando confirmación, Confirmado, No hubo lugar, Salida cancelada, Reserva cancelada, Sin respuesta, La salida ya pasó; «La salida cambió al …» si se reprogramó).
- **Pedir lugar:** cuántos autos (1 a 4, sin pasarse de lo que se ve), ciudad de retiro, ciudad de entrega (viene con el destino) y qué autos (opcional, «solo marca y modelo»). Las ciudades aceptan solo letras, espacios y `. , - '`, con un «número de nombre» opcional al principio («25 de Mayo», «9 de Julio»); fuera de eso, sin dígitos, @, / ni nada con forma de link o alias (`ciudad_valida()` en la base y la misma regla en Zod), así un pedido no puede meter datos de pago en los WhatsApp de la oficina; el «qué autos» nunca va en un WhatsApp ni en la auditoría. Queda **pendiente y no ocupa lugar**. La base vuelve a validar todo al enviar. El proxy corta los envíos del formulario (POST con el encabezado `next-action`) de más de 16 KB a `/seguimiento`; el matcher filtra por ese encabezado, así abrir el link no pasa por el proxy en Next. En Netlify el proxy es una función edge que se elige por ruta: si el adaptador evalúa el encabezado adentro de la función, abrir el link igual puede despertarla (responde enseguida, pero la primera vez del día puede tardar un poco más).
- **La oficina:** aviso push «🙋 Pedido de lugar» (Más → Notificaciones, de entrada solo el dueño), Inicio («Pedidos de lugar» para dueño y administración; «Reservas para cargar» para administración), `/pedidos` (Pendientes, Para cargar, Resueltos; tabla en la compu) y `/pedidos/<id>`: **Aprobar N lugares** reserva los lugares en el viaje, sin autos ni precio; después **📲 Avisarle** abre WhatsApp con la confirmación y el link. **No puedo** guarda el motivo y puede avisar por WhatsApp. **Cargar autos** abre Editar viaje con el cliente y N renglones; solo mientras el viaje está programado o reprogramado (en retiro: «no se pueden sumar autos»). Los autos de ese cliente cargados en el viaje **desde que pidió** (aunque sea antes de aprobar) consumen la reserva solos; si ya están todos, al aprobar queda cargado (o **Ya lo cargué**). **Deshacer** vuelve el pedido a pendiente (solo sin autos cargados, con `deshacer_aprobacion()` y en la auditoría) y **Liberar reserva** la cancela con motivo. Una reserva sin cargar cuando el viaje ya salió o pasó la fecha queda **Salió sin cargar** y no ocupa lugar. Aprueban el dueño y administración.
- **Viaje:** sección **Lugares** con ocupados, reservados y libres, el interruptor **Mostrar en próximas salidas**, «El cliente ve: Pilar → Córdoba · jueves 14/01» (lo arma la base con las mismas funciones que el link) y por qué no se muestra si está prendido.
- **Configuración → Empresa** (con la función prendida): tarjeta **Salidas que ven tus clientes** con las que se publican ahora (día, lo que ve el cliente y link al viaje) y las que quedaron afuera por un destino que no parece una ciudad (con lo cargado y link a Editar). Cancelar el viaje deja sus pedidos pendientes y reservas sin cargar cancelados («Se canceló el viaje»).
- **Deudas aceptadas:** sin contador de intentos del token (los límites son por pedido guardado); la reserva es por viaje, no por tramo; Editar viaje no marca solo el pedido como cargado (lo hace el consumo por cliente); el cliente no cancela ni edita su pedido (va por WhatsApp); `/pedidos` muestra hasta 200 sin paginar. El control de capacidad al cambiar la unidad es un trigger diferido: corre al confirmar la transacción; el de los autos corre también al pasar un auto de viaje o de cliente. Como `version_viaje()` usa toda la fila, sumar la columna `publicar_salida` cambió la versión de todos los viajes una vez (un formulario de edición abierto durante la migración pide recargar), y cada toque del interruptor también la cambia.

## Asistente con IA (consultas y cambio de estado de viajes)

El 💬 responde con los datos de la empresa usando Claude Haiku (API de Anthropic) con herramientas de solo lectura (`lib/ia/`): quién debe, vencidos, cobros, próximos viajes, lugares libres, buscar un auto, resultados, ganancia, gastos, choferes, unidades (con el mantenimiento vencido o por vencer, si la empresa lo lleva) y clientes. A Anthropic nunca se le pasan teléfonos, WhatsApp, mails, DNI ni notas. Cada herramienta reusa la consulta de la pantalla con la sesión de quien pregunta (RLS); la IA nunca calcula: copia montos ya formateados y un verificador descarta cualquier número que no esté en los datos. Cada respuesta trae el link al detalle. El chofer no lo tiene; la oficina sin permiso de ganancia no ve esa herramienta.

Para prenderlo (una vez):

1. En la [consola de Anthropic](https://console.anthropic.com): crear una clave y **poner un límite de gasto mensual** (es lo que de verdad frena la plata).
2. En Netlify → Site configuration → Environment variables: `ANTHROPIC_API_KEY`, con **Contains secret values** marcado y **Different value for each deploy context**, con la clave solo en **Production** (las vistas previas de cada PR corren código sin revisar: sin la clave quedan en beta). En el plan gratis «Specific scopes» está bloqueado: no hace falta, porque marcarla como secreta ya la limita a Builds, Functions y Runtime (sin Post processing). Nunca `NEXT_PUBLIC_`. Volver a publicar (Deploys → Trigger deploy).
3. En `/plataforma` → Asistente: prender «Asistente beta» para la empresa y después «Responder con IA». Tope por empresa (50 por día por defecto) y tope general (200), con Face ID reciente; queda en la auditoría.

Si la API falla, no hay crédito, se llega al tope o el modelo no responde, contesta como la beta. Costo estimado: US$ 0,002 por consulta. `consultas_ia` guarda herramientas, resultado, tokens, costo y tiempo (sin el texto); el texto queda en `preguntas_asistente` y vence a los 90 días. En las pruebas, `ANTHROPIC_SIMULADO=1` reemplaza la API; en Netlify se ignora siempre.

**Cambiar el estado de un viaje (paso 1 de acciones).** Si el dueño o la oficina escriben «Arrancó el V-0012» o «Estoy retirando los autos del viaje a Córdoba», la herramienta `estado_viaje` busca el viaje y el código arma una tarjeta «¿Paso el V-0012 a En viaje?» con **Confirmar** y **No, dejalo como está**. Nada cambia hasta el toque; el modelo nunca escribe. Confirmar llama a `confirmar_propuesta_ia` (con los permisos de quien toca, en una sola transacción con `cambiar_estado_viaje`: RLS y auditoría como desde el viaje) y durante 15 minutos ofrece **Deshacer**. Solo pasa a «En retiro» o «En viaje», desde programado, reprogramado o en retiro. «Entregué» no se confirma desde el chat: lleva al viaje, porque la entrega pide firma y deshacerla borraría la fecha de entrega de todos los autos. Si el viaje cambió entre la propuesta y el toque, no pisa nada y lo avisa. `propuestas_ia` (migración `20270126000000_propuestas_ia.sql`) guarda viaje, estados y resultado (sin texto); `/plataforma` muestra cuántas se confirmaron, descartaron, deshicieron o quedaron sin respuesta, sin contar a soporte. Límite: 3 propuestas por consulta, sobre consultas propias de menos de 15 minutos.

Antes de prenderlo para una empresa real: aceptar los términos de datos (DPA) de Anthropic y nombrar a Anthropic como subencargado en la política de privacidad y en el contrato con la transportista (a la API van nombres de clientes y choferes con montos; nunca DNI, teléfonos ni mails). Deuda aceptada: el costo y el resultado de cada consulta los informa el servidor con la sesión del usuario, así que sirven para medir, no para facturar. Que la suma de los topes por empresa no pase el tope general (en `/plataforma` aparece un aviso).

## Notificaciones en el celular

Más → **Notificaciones** (dueño y administrativo; se apaga por empresa desde el backoffice). Web Push, gratis, sin servicios pagos:

- **Resumen de cobros** a las 9 (solo si hay plata pendiente; por defecto prendido para el dueño) y **Mañana sale un viaje** a las 19.
- **No mostrar montos** (la base ni siquiera manda la plata; viene prendido para el dueño y apagado para el administrativo) y **horario de silencio** (22 a 8 por defecto).
- Inicio invita a activarlas con un toque (no al mismo tiempo que Face ID; «Ahora no» la esconde 30 días). Al cerrar sesión, ese celular deja de recibir avisos de la cuenta.
- En iPhone andan solo con TrakRoad instalada en la pantalla de inicio (iOS 16.4 o más).

Cómo funciona: la función programada `netlify/functions/notificar.mts` corre cada 15 minutos de 9 a 23 h. Entra a la base con la clave pública más un **secreto compartido** (nunca con la clave de servicio): `generar_notificaciones` decide qué avisar a quién, la función lo manda con `web-push` y `marcar_notificaciones` anota cómo salió (los dispositivos borrados se dan de baja solos).

Configuración (una vez, sin pegar las claves en ningún chat):

1. Generar las claves VAPID: `npx web-push generate-vapid-keys`.
2. En Netlify: `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` y `NOTIFICACIONES_SECRETO` (al menos 32 caracteres al azar, por ejemplo `openssl rand -hex 32`).
3. En Supabase, el mismo secreto en el Vault: `select vault.create_secret('<secreto>', 'notificaciones_secreto');`
4. Volver a publicar. Sin estas variables la app funciona igual y no manda nada.

Cuidados: en Netlify, `VAPID_PRIVATE_KEY` y `NOTIFICACIONES_SECRETO` van solo en el contexto **Production** (marcadas como secretas: en el plan gratis no se puede elegir solo Functions, pero secreta ya las limita a Builds, Functions y Runtime): así no llegan a los deploy previews de los pull requests. El secreto da acceso a los avisos de todas las empresas: para rotarlo, cambiarlo a la vez en el Vault (`select vault.update_secret(id, '<nuevo>') from vault.secrets where name = 'notificaciones_secreto';`) y en Netlify.

Avisos de lo que pasa (migración `20270106000000_mas_notificaciones.sql`):

- **💵 Entró un pago**: cobros que registra **otro** usuario, agrupados por corrida, con el nombre del cliente (y el monto, salvo «No mostrar montos»). Por defecto prendido para el dueño y apagado para el administrativo.
- **✅ Auto entregado**: constancias que registra el chofer (por su link) u otro usuario, con «Mandale la constancia al cliente» (abre las constancias del viaje). Solo patente, auto y número de viaje: **nunca** nombre ni DNI de quien recibe (Ley 25.326).
- **🚛 Se agregó un viaje para mañana**: solo si ya salió el aviso de las 19 de ese día; no le avisa a quien lo cargó o lo movió (mira la auditoría). Lo que se carga de noche, en el silencio, sale a la mañana como «para hoy». Sigue la llave de «Mañana sale un viaje».
- **🔧 Mantenimiento**: una vez por día desde la hora del resumen, cuando un control pasa a próximo o vencido (misma lógica que la pantalla de mantenimiento: los casos compartidos de `test/casos/mantenimiento.json` los prueban Vitest y SQL).

Reglas: nunca se avisa al autor de la acción; cada evento se avisa una sola vez (`notificaciones_eventos`); lo que cae en el horario de silencio se junta y sale al terminar (ventana de 48 h, y nunca de antes de que el usuario activara su primer dispositivo); tope de 8 avisos de estos tipos por usuario y por día; con un aviso apagado, lo que pasa se da por visto (al prenderlo no llega lo de antes); si antes de salir se anulan los pagos o las constancias, se mueve el viaje o se desactiva el control, el aviso queda descartado con motivo (no se borra).

Pendiente: la versión vieja de `guardar_preferencias_notificacion` (5 parámetros) queda una entrega más por compatibilidad y después se da de baja con otra migración.

Límites: hasta 5 dispositivos por usuario (el más viejo se da de baja), tandas de 100 avisos por corrida y cada aviso sale como mucho 3 veces. Con un secreto equivocado la base no escribe nada.

## Arrancar la empresa real (una vez)

`supabase/admin/arrancar_empresa_real.sql` crea la empresa limpia (sin datos de prueba), copia si querés las unidades y choferes de la demo, y pasa tu usuario a la empresa nueva como dueño. No es una migración: se corre a mano en el SQL Editor.

1. Abrí el archivo en GitHub, tocá **Raw** y copiá todo.
2. En el SQL Editor, pegalo y **completá la parte "Completá acá"**: tu email (el mismo con el que entrás), el del administrativo si ya lo tenés, y si querés copiar la flota.
3. Tocá **Run**. Abajo aparecen los avisos de lo que hizo.
4. Volvé a entrar a la app: vas a ver la empresa nueva vacía. Cargá las tarifas reales en **Configuración → Tarifas** (o importalas desde Excel) y revisá unidades y choferes.

Si querés seguir mostrando la demo, poné otro email tuyo en `v_email_demo`: queda una invitación para entrar a la demo con ese usuario.

## Historia de demo para Métricas (opcional)

`supabase/demo/historia_6_meses.sql` carga 5 meses de viajes y cobros **ficticios** en la empresa "Rovirosa (demo)", para mostrar cómo se ven los gráficos con uso real. No es una migración: se corre a mano en el SQL Editor (una vez; si se corre de nuevo, no duplica). Todo queda marcado con la nota "Historia de demo". Cuando Rovirosa empiece a cargar datos reales, conviene hacerlo en una empresa nueva, sin datos de prueba.

## Pruebas

Las pruebas corren **solas en cada pull request** con GitHub Actions (`.github/workflows/pruebas.yml`): el PR muestra ✅ o ❌. Para que GitHub no deje unir un PR con ❌: **Settings → Branches → Add branch protection rule** → `main` → tildar **Require status checks to pass before merging** y elegir **pruebas**.

| Comando | Qué prueba | Necesita |
| --- | --- | --- |
| `npm test` | Lógica de plata, fechas, viajes, cobros y comprobantes (Vitest) | Nada |
| `npm run test:sql` | Migraciones contra Postgres: seguridad por empresa, reglas de cobro, viajes, resultados y Storage | Postgres local |
| `npm run test:e2e` | La app en un navegador a 375 px (celular) y 1280 px (computadora), de punta a punta, contra un Supabase simulado | Postgres local y Playwright |

Las pruebas de Postgres usan las variables estándar (`PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`). Por ejemplo, con un Postgres en Docker:

```bash
docker run -d -p 5432:5432 -e POSTGRES_PASSWORD=postgres postgres:16
```

```bash
PGHOST=localhost PGUSER=postgres PGPASSWORD=postgres npm run test:sql
```

Qué hay en `test/`:

- `stub_supabase.sql` y `stub_storage.sql`: lo mínimo de Supabase (auth y Storage) para correr las migraciones en un Postgres común.
- `pruebas_*.sql`: cada caso imprime `OK` o corta con `FALLA`. `sql/correr.sh` las corre todas y además `sql/renumerar_viajes.sh` (la migración del código de viaje sobre viajes de varias empresas mezclados) `sql/concurrencia_numero.sh` (dos cargas de viaje a la vez en sesiones reales) `sql/concurrencia_envio_constancia.sh` (dos toques a la vez en «Mandar» la constancia) `sql/concurrencia_seguimiento.sh` (dos toques a la vez en «Mandar seguimiento» sin link previo) y `sql/concurrencia_salidas.sh` (dos aprobaciones a la vez con un lugar libre, una aprobación contra Editar viaje y un pedido de lugar contra Editar viaje del mismo cliente, sin deadlock). `pruebas_rls.sql` es la versión original de la fase 1, para leer a ojo; `pruebas_fase1.sql` es su versión automática.
- `e2e/`: el Supabase simulado (aplica las políticas reales de la base), los scripts de cada sprint y los corredores.

## Kit de inicio

Todo lo necesario para arrancar el sistema con Claude Code, sin esperar a Rodrigo.

## Qué hay en esta carpeta

| Archivo | Para qué sirve |
| --- | --- |
| `CLAUDE.md` | Contexto y reglas que Claude Code lee en cada tarea |
| `docs/especificacion.md` | Especificación del MVP, enfocada en la fase 1 |
| `supabase/migrations/20261124000000_esquema_fase1.sql` | Esquema de la base: tablas, seguridad por empresa, reglas de cobro y auditoría |
| `supabase/seed.sql` | Datos de prueba ficticios: 12 viajes, 22 autos, 15 pagos |
| `prompts/sprint-1.md` | El pedido para pegar en Claude Code y arrancar |
| `test/` | Pruebas de seguridad y de reglas de cobro (para Postgres local) |
| `docs/datos-simulados/` | Los CSV de los viajes simulados |

## Primeros pasos

### 1. Crear las cuentas (todas gratis)

- **GitHub**: creá un repositorio **privado** llamado `rovirosa` y subí esta carpeta.
- **Supabase**: creá un proyecto nuevo. Elegí la región de São Paulo, que es la más cercana. Guardá la contraseña de la base en un lugar seguro.
- **Netlify**: la vas a necesitar al final del sprint para publicar la app. Su plan gratis permite uso comercial.

### 2. Instalar en tu computadora

- **Node.js** (versión LTS) y **Git**.
- **Claude Code**, siguiendo la guía oficial en docs.claude.com.

### 3. Crear la base de datos

En Supabase, abrí el **SQL Editor**:

1. Pegá el contenido de `supabase/migrations/20261124000000_esquema_fase1.sql` y tocá **Run**.
2. Pegá el contenido de `supabase/seed.sql` y tocá **Run**.

### 4. Crear tu usuario

1. En Supabase, en **Authentication → Users**, agregá un usuario con tu email y una contraseña, marcado como confirmado.
2. Volvé al SQL Editor y corré esto, cambiando el email por el tuyo:

```sql
insert into public.perfiles (user_id, empresa_id, nombre, rol)
select id, '00000000-0000-4000-8000-000000000001', 'Gabi', 'dueno'
from auth.users
where email = 'TU_EMAIL@ejemplo.com';
```

Sin este paso el login funciona pero no vas a ver ningún dato: es la seguridad por empresa haciendo su trabajo.

### 5. Arrancar el sprint 1

1. En la configuración del proyecto de Supabase, en la sección **API**, copiá la URL del proyecto y la **anon key**. Nunca uses la service role key en la app.
2. Abrí Claude Code en la carpeta del repositorio.
3. Pegá el contenido de `prompts/sprint-1.md`.
4. Revisá el plan que te propone antes de darle el OK.

Cuando Claude Code te pida las claves, ponelas en `.env.local`, que ya está en `.gitignore` y no se sube a GitHub.

## Mientras tanto, pedile a Rodrigo por WhatsApp

- Cuántos autos lleva cada mosquito.
- Tarifas reales por ruta y litros que gasta cada unidad en cada ruta.
- Si cobra anticipo y en qué moneda cobra los viajes al exterior.
- Qué empresa le provee el GPS.
- Cada cuántos km hace el service de cada unidad.

Con eso, la demo de febrero va a mostrar sus propias rutas y precios.

## Pruebas de la base (opcional)

Las pruebas de `test/pruebas_rls.sql` verifican que cada empresa ve solo sus datos, que un chofer no ve precios, que nada se puede borrar y que no se puede cobrar de más. Están pensadas para un Postgres local con `test/stub_supabase.sql`, que simula lo mínimo de Supabase. Claude Code puede adaptarlas para correrlas automáticamente en el proyecto.

## Datos de prueba

Todo es ficticio: la empresa se llama "Rovirosa (demo)" y los clientes tienen "(ficticio)" en el nombre. Totales del seed: $ 22.250.000 facturado, $ 13.550.000 cobrado y $ 8.700.000 por cobrar.

## Sin proxy: la guardia corre en el servidor principal

Antes, un *proxy* (middleware) revisaba la sesión antes de cada pedido. En Netlify corre en los servidores "edge", que tardan en despertar (hasta 3,5 s medidos). Ahora todo lo revisa `lib/guardia.ts` dentro del servidor principal, que se mantiene despierto (`netlify/functions/despertar.mts`).

- **Cada** `page.tsx` y `layout.tsx` privado empieza con `await exigirApp()`; cada acción del servidor con `await exigirAppAccion()`; cada descarga (`route.ts`) con `exigirAppRuta(request)`. Next.js no vuelve a armar el layout al cambiar de pantalla, por eso la guardia va en cada una. `lib/guardia.test.ts` falla si falta en alguna.
- **Pase vencido** (la app estuvo cerrada más de una hora): una pantalla no puede guardar cookies, y renovar desde ahí gastaría el *refresh token*. Por eso no se renueva en el servidor: se muestra `app/unauthorized.tsx` ("Un momento…"), el celular renueva y recarga la misma dirección. Acciones y descargas sí renuevan en el servidor. Mientras la app está abierta, `SesionViva` renueva sola.
- **Bloqueada**: `app/forbidden.tsx` no manda nada de la pantalla y lleva a `/desbloquear?volver=…`.
- La métrica de uso diario (`registrar_acceso`) se anota en `/desbloquear/armar` y `/desbloquear/latido`.
- Prueba de punta a punta: `test/e2e/38-guardia.cjs` recorre todas las pantallas sin sesión, con el pase vencido y bloqueada.

## Face ID más rápido al desbloquear

- Si la app abre bloqueada (o en `/desbloquear`), un script del `<head>` (`lib/desafio-llave.ts`) le pide a Supabase el desafío de la llave antes de que cargue el resto. `Bloqueo` lo usa (o pide uno nuevo si tiene más de 2 minutos) y, si Face ID se cancela, el toque reusa el mismo.
- Después de Face ID, un solo viaje: `/desbloquear/llave` verifica la firma con Supabase, comprueba que sea la misma persona que estaba (si no, no guarda nada), guarda la sesión y desbloquea. Solo desbloquea: sin sesión abierta responde 401 y la app va al login.
- El login con llave (`app/login/BotonLlave.tsx`) sigue igual (`signInWithPasskey` + `/desbloquear/confirmar`).

## Tablero de adopción (para el equipo de TrakRoad)

`/plataforma` muestra si cada empresa usa la herramienta: días de uso por persona, viajes y cobros cargados por semana, plata recuperada, días de cobro, pasos de activación y alertas (alguien que no entra hace 3 días, una semana sin viajes, entregas sin cobros registrados, vencidos que crecen, un rol sin usuario). Los umbrales están en `lib/plataforma.ts` (`UMBRALES`).

- Solo lo ven los **admins de plataforma** (tabla `admins_plataforma`). Se cargan a mano en la base, en el SQL Editor de Supabase: `insert into public.admins_plataforma (user_id) select id from auth.users where email = '…';`. Desde la app no se puede leer ni escribir esa tabla.
- La función `adopcion_plataforma()` cruza empresas, por eso devuelve solo números, nombres y roles (sin emails, clientes, viajes ni patentes) y nada si quien llama no es admin.
- Los ingresos de los admins (soporte) no cuentan como uso de la empresa.
- Para un admin aparece **Más → Adopción y salud**; para el resto, el link da "no encontrado".

### Salud y rendimiento, con avisos por Telegram

Arriba de `/plataforma` está el bloque **Salud de la plataforma**. Todo vive en la base (migración `20261223000000_salud_plataforma.sql`), así los avisos salen aunque Netlify esté caído:

- **Chequeo cada 10 minutos** (pg_cron + pg_net): la base visita `/login` y `/api/salud` (que responde si la app llega a la base y cuánto tardó). Queda en `chequeos_salud`.
- **Flujos clave medidos en el servidor** (`lib/flujos.ts`, después de responder, sin sumar tiempo): iniciar sesión, entrar y desbloquear con Face ID, cargar viaje, registrar cobro, recordatorio, el link del chofer (entrega y fotos) y los mails de acceso (contraseña y alta, sin sesión: `registrar_flujo_mail`, solo con el secreto del servidor, topes de 60 por hora y 300 por día, y sin guardar el email). Solo flujo, tiempo, resultado, empresa y rol (`eventos_flujo`). Los rechazos de negocio (por ejemplo, cobrar de más) no cuentan como falla.
- **Alertas** (`salud_problemas()`): la app no responde 2 chequeos seguidos; la base no responde; el chequeo automático se frenó; un flujo falla más de 1 de cada 5 veces (con 5 intentos o más en la última hora); un flujo tarda más de lo normal 3 de cada 4 veces (umbrales en `umbral_flujo_ms()`); **no salen los mails de acceso** (`mail_caido`, migración `20270113000000_alerta_mails.sql`): con un solo mail fallado en la última hora, porque son pocos por semana; se resuelve cuando sale el siguiente y no se vuelve a abrir por 3 horas. Si se llena el tope de la hora, un aviso leve (`mail_tope`) dice que la medición está saturada. Cada problema avisa **una vez** al empezar y otra al resolverse (`alertas_salud`). Para cerrar se exige más que para abrir (`salud_sigue()`): nunca se da por resuelto por falta de datos.
- **Topes contra abuso**: 30 mediciones por hora por persona y flujo (120 fotos por link), 2000 por día por empresa.
- **Telegram**: se revisa que haya recibido cada aviso (`avisos_telegram.entregado`); si no (token revocado, chat equivocado), el tablero lo muestra.
- **Resumen diario a las 8:45**: cómo anduvo la plataforma ayer y, por empresa, viajes y cobros cargados y cuántos usuarios no entran (sin decir quiénes: el detalle, en `/plataforma`).
- **Respaldo desde GitHub** (`.github/workflows/salud-respaldo.yml`, cada 2 horas): si se cae Supabase entero o se frena su chequeo automático, la base no puede avisar; este chequeo corre afuera y avisa igual (`/api/salud` dice hace cuántos minutos corrió el último chequeo). Cada 2 horas porque el repo es privado y GitHub da 2000 minutos gratis por mes.
- **Consultas más lentas** de la base (`pg_stat_statements`), plegadas al final del bloque.

**Configurar el bot de Telegram** (una sola vez; el token nunca va al código ni al chat):

1. En Telegram, hablale a **@BotFather** → `/newbot` → guardá el token que te da.
2. Mandale cualquier mensaje a tu bot nuevo (si no, no te puede escribir).
3. Tu número de chat: escribile a **@userinfobot** en Telegram y te lo dice.
4. En Supabase → **Integrations → Vault → Add new secret** (no en el SQL Editor: ahí queda en el historial): `telegram_token` con el token y `telegram_chat_id` con el número de chat.
5. Probá en el SQL Editor: `select public.enviar_telegram('Hola desde TrakRoad');`
6. En GitHub → Settings → Secrets → Actions: `TELEGRAM_TOKEN` y `TELEGRAM_CHAT_ID` (para el respaldo). Probalo en **Actions → Salud (respaldo) → Run workflow**, tildando "Mandar un mensaje de prueba": tiene que llegar "✅ Respaldo de GitHub conectado". Si la corrida sale en rojo, los secrets no coinciden con los del Vault.

Antes del paso 3, abrí tu bot en Telegram y tocá **Iniciar**: un bot no puede escribirle a quien no le escribió antes (Telegram responde "chat not found"). Si el token se ve en una captura o un chat, cambialo con `/revoke` en @BotFather y actualizalo en los dos lugares.

**No publicar el esquema `net` en la API** (Supabase → Settings → API → Exposed schemas: solo `public` y `graphql_public`). pg_net lo instala Supabase con permisos abiertos que no se pueden sacar; si `net` se publicara, cualquiera con la clave pública podría pedir URLs desde la base o leer las respuestas de Telegram.

Para mandar los avisos a otra dirección de la app (otro dominio): `update public.plataforma_config set url_app = 'https://…';`.

**Empresas de prueba** (demos y ensayos): marcalas en el SQL Editor para que no cuenten como uso:
`update public.empresas set es_prueba = true where id = '<id de la empresa>' returning nombre;` (por id: el nombre se puede repetir; `returning` confirma cuál quedó marcada; con `false` vuelve a contar). `supabase/admin/arrancar_empresa_real.sql` ya marca la demo.
En **Adopción y salud** aparecen al final, con "De prueba" y sin alertas, y no salen en el resumen diario de Telegram. La salud de la app (chequeos y tiempos de los flujos) sí las incluye. Su tarjeta sigue mostrando los viajes y cobros de las últimas 4 semanas: si una empresa de prueba empieza a usarse en serio, desmarcala. Solo se marca desde la base: una empresa no puede marcarse a sí misma. Para las cuentas de demo, mejor esto que hacerlas admins de la plataforma: un admin ve todas las empresas.
