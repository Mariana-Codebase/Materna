# Materna

Materna es un prototipo académico para acompañar la gestación y el cuidado de niñas y niños desde el nacimiento hasta los 12 años en Medellín. Una gestante o una madre/cuidadora organiza en un solo lugar las citas, vacunas, controles y actividades del embarazo de cada perfil, encuentra las sedes maternas que publica su EPS y consulta un asistente que explica el uso de la aplicación sin dar orientación clínica.

El prototipo es independiente de las EPS. No se conecta a sus sistemas, no agenda ni confirma citas y no ve historias clínicas. Todos los datos de la demostración son ficticios y así deben seguir.

Equipo: Mariana Sinisterra Orobio, Michael Daniel Colmenares y Ana Sofía Suárez Arismendy.

## Qué hace cada rol

| Rol | Puede hacer | No puede hacer |
|---|---|---|
| Gestante | Crear perfiles gestantes e infantiles, registrar citas, vacunas, controles y actividades del embarazo, guardar su EPS, buscar sedes, usar el asistente, leer contenidos publicados | Ver perfiles de otras cuentas, gestionar usuarios o contenidos |
| Madre / cuidadora | Lo mismo para perfiles infantiles de 0 a 12 años | Crear perfiles gestantes |
| Administradora | Crear fichas de contenido, enviarlas a revisión, publicar las aprobadas, asignar roles, ver la actividad | Aprobar fichas, ver perfiles o registros personales |
| Revisor de contenidos | Aprobar o devolver fichas en revisión con observaciones | Publicar, crear fichas, asignar roles, ver datos personales |

Los permisos se comprueban en el servidor en cada solicitud. La interfaz solo oculta lo que el rol no puede usar.

## Cuentas de demostración

Todas usan la contraseña `admin123` y aparecen como tarjetas en la pantalla de ingreso.

| Persona | Correo | Rol | Datos de ejemplo |
|---|---|---|---|
| Luna Ríos | luna@materna.demo | Gestante | EPS SURA, una cita próxima, ecografía, curso de preparación y vacuna |
| Elena Sol | elena@materna.demo | Madre / cuidadora | Savia Salud, dos perfiles infantiles con cita, control y vacuna |
| Nora Alba | admin@materna.demo | Administradora | |
| Bruno Paz | revisor@materna.demo | Revisor | Una ficha pendiente de revisión |

Las fechas de ejemplo se calculan contra el día en que corre la migración `materna-demo-fechas-v1`, así que al desplegar el Inicio muestra eventos próximos.

## Funciones

**Inicio.** Muestra los próximos eventos del perfil seleccionado, las fechas pasadas que siguen como programadas y los recordatorios de citas de hoy y mañana. Los recordatorios solo se ven con la aplicación abierta; no son notificaciones del navegador ni correos.

**Mis perfiles.** Crear, seleccionar y eliminar perfiles. Eliminar un perfil borra también sus registros, previa confirmación en la misma tarjeta.

**Agenda, Vacunas, Controles y Embarazo.** Cada registro tiene nombre, fecha, sede u observación y estado (programada, reprogramada, realizada o cancelada). Las acciones dependen del estado: los registros abiertos se pueden marcar como realizados, reprogramar o cancelar, y cualquier registro se puede eliminar con confirmación. La Agenda incluye un calendario mensual. Materna no calcula esquemas de vacunación, semanas de gestación, riesgo ni crecimiento.

**Servicios.** Directorio de sedes maternas de las EPS que operan en Medellín, filtrable por EPS, servicio y texto. Cada tarjeta muestra la dirección y el teléfono publicados, el nombre del servicio tal como lo publica la fuente, el enlace a esa fuente, una búsqueda en el mapa y un botón para usar la sede en una cita. La EPS elegida se puede guardar en la cuenta.

**Asistente.** Responde preguntas de uso de la aplicación y de ubicación de sedes. Ver la sección del asistente más abajo.

**Contenidos.** Fichas informativas con un flujo de borrador, revisión, aprobación y publicación. Las familias solo ven las publicadas. El flujo es académico y no equivale a validación clínica.

**Mi cuenta y Permisos.** Datos del acceso, EPS de referencia, privacidad y alcance del rol. La sesión se cierra tras 15 minutos sin actividad; cualquier acción la renueva, y si vence la pantalla de ingreso lo avisa.

## Directorio de EPS

El índice es la página de la Secretaría de Salud de Medellín sobre la Ruta Materno Perinatal, que enlaza la oferta de cada EPS que opera en la ciudad: SURA, Savia Salud, Nueva EPS, Salud Total, Sanitas, Coosalud y el régimen del magisterio (Sumimedical). El Decreto 0182 de 2026, que reducía las EPS autorizadas en Medellín, fue suspendido por el Consejo de Estado en mayo de 2026; por eso Sanitas y Coosalud siguen en la lista.

`lib/directory.mjs` une dos fuentes. Los dos PDF de maternas de SURA (consulta y urgencias) se descargan y se interpretan en el servidor con `lib/sura-parser.mjs`, con caché de seis horas; si la descarga falla se usa la copia de `lib/sura-snapshot.json` y la interfaz lo indica. Las demás EPS están en `lib/eps-medellin.json`, transcrito a mano el 1 de diciembre de 2026 desde la fuente oficial de cada una.

| EPS | Sedes | Fuente |
|---|---|---|
| EPS SURA | 33 | PDF de IPS básicas para maternas y de IPS con urgencias para maternas |
| Savia Salud | 30 | Red prestadora materno perinatal 2025 |
| Nueva EPS | 7 | Red de control prenatal en Medellín y ficha de urgencias obstétricas (páginas sin fecha) |
| Salud Total | 10 | Red materna de Medellín (2023) y red de atención del parto (2025) |
| Coosalud | 2 | Ruta de salud sexual en Medellín, una IPS por régimen, sin direcciones publicadas |
| Sanitas y magisterio | 0 | Solo canal de contacto; la Alcaldía no enlaza un listado de sedes |

Los servicios se normalizan en cinco categorías para filtrar: consulta materna, urgencias maternas, atención del parto, ayudas diagnósticas y procedimientos quirúrgicos. El texto original de cada fuente queda en el campo `published` de la sede; por ejemplo, la "Atención inmediata" de Savia se muestra como urgencias maternas. Se excluyó la sede "Plaza Beillin" de Virrey Solís porque su dirección parece estar en Bello.

Para actualizar una EPS se edita su bloque en `lib/eps-medellin.json`, se cambia `reviewedAt` y se ejecuta `npm test`. Las pruebas validan que cada sede tenga una EPS y una fuente conocidas, servicios válidos, enlace HTTPS, identificador único y el conteo esperado por EPS, así que un cambio en los conteos obliga a actualizar también la prueba.

Límites que la interfaz deja explícitos: cada EPS asigna una IPS primaria a sus afiliadas, así que la lista no confirma que una sede corresponda a una persona; algunas fuentes son de años anteriores o no tienen fecha; no se inventan horarios, teléfonos ni direcciones ausentes; los enlaces al mapa son búsquedas, no coordenadas verificadas.

## Asistente

`lib/assistant.mjs` decide primero si puede responder sin modelo. Las preguntas que mencionan síntomas, medicamentos o tratamientos reciben una remisión a orientación profesional. Las preguntas sobre sedes se responden con el directorio, filtradas por la EPS que nombre la pregunta o, si no nombra ninguna, por la EPS guardada en la cuenta; si esa EPS no publica sedes, la respuesta da su canal de contacto. Las preguntas sobre el uso de la aplicación tienen respuestas locales para los casos frecuentes.

Las demás preguntas van a la Responses API de OpenAI con `store:false`, las instrucciones de `lib/agent-context.mjs`, la pregunta y los datos de referencia del directorio. No se envían perfiles, registros, historial ni datos de la cuenta. La respuesta se valida con un esquema JSON y se descartan las fuentes que no existan en el directorio. Hay un límite compartido de 100 consultas por hora, un timeout de 20 segundos y los errores nunca incluyen la clave. Sin `OPENAI_API_KEY` la interfaz dice que está en modo de guía local en lugar de simular una IA.

`store:false` no implica retención cero por parte del proveedor. La interfaz pide autorización explícita antes de enviar cada pregunta y recuerda usar ejemplos ficticios. Las reglas y el prompt no son un filtro clínico validado: Materna no debe usarse para diagnóstico, triaje ni prescripción.

Para comprobar que el asistente está conectado en un despliegue: entrar con Luna, abrir Asistente y ver la línea de estado. "IA disponible · OpenAI" indica que hay clave; una pregunta general debe mostrar "IA · OpenAI · contexto Materna" debajo de la respuesta. "No se pudo conectar con la IA" significa que la clave existe pero la cuenta no tiene saldo o acceso al modelo.

## Arquitectura

La aplicación no usa frameworks. El frontend es una página con JavaScript sin dependencias (`public/app.js`) y el backend es una única función HTTP (`lib/handler.mjs`) que en Vercel se expone en `api/handler.mjs` y en local la sirve `server.mjs`.

```
api/handler.mjs          Entrada de la función de Vercel
lib/handler.mjs          Rutas, autenticación, permisos, migraciones y datos demo
lib/storage.mjs          Cliente libSQL: Turso en Vercel, SQLite local en data/demo.db
lib/directory.mjs        Directorio unificado de EPS y caché de SURA
lib/sura-parser.mjs      Lectura de los PDF de SURA con pdfjs
lib/eps-medellin.json    Sedes, fuentes y canales de las demás EPS
lib/assistant.mjs        Respuestas locales y llamada a OpenAI
lib/agent-context.mjs    Instrucciones del asistente
public/                  index.html, app.js, style.css, logo.svg
tests/                   Pruebas con node:test
```

Tablas: `users`, `user_roles`, `user_prefs` (EPS de referencia), `sessions`, `members` (perfiles), `records`, `contents`, `audit`, `assistant_limits` y `migrations`. Las migraciones son idempotentes y se registran por nombre en `migrations`.

Seguridad: contraseñas con scrypt y sal; cookie de sesión `HttpOnly`, `SameSite=Strict` y `Secure` en Vercel; verificación de origen en solicitudes de escritura; límite de cinco intentos de ingreso por correo y origen durante 15 minutos; cabeceras CSP, `nosniff` y `no-referrer`; consultas parametrizadas; escape de HTML en toda la interfaz; registro de auditoría de las acciones relevantes.

## API

Todas las rutas responden JSON. Salvo las tres primeras, requieren sesión.

| Método | Ruta | Uso |
|---|---|---|
| POST | `/api/register` | Crear cuenta de gestante o cuidadora, con EPS opcional |
| POST | `/api/login` | Ingresar |
| GET | `/api/eps` | Lista pública de EPS para el registro |
| GET | `/api/me` | Usuario actual |
| PUT | `/api/me/eps` | Guardar o quitar la EPS de referencia |
| POST | `/api/logout` | Cerrar sesión |
| GET, POST | `/api/members` | Listar y crear perfiles |
| DELETE | `/api/members/:id` | Eliminar un perfil y sus registros |
| GET | `/api/records?member=:id` | Registros de un perfil |
| POST | `/api/records` | Crear registro |
| PUT, DELETE | `/api/records/:id` | Cambiar fecha o estado, eliminar |
| GET | `/api/directory` | Directorio de EPS |
| GET | `/api/assistant/status` | Estado del asistente |
| POST | `/api/assistant` | Pregunta al asistente |
| GET, POST | `/api/contents` | Fichas de contenido |
| PUT | `/api/contents/:id` | Editar, enviar, aprobar, devolver o publicar |
| GET | `/api/users` | Usuarios (administración) |
| PUT | `/api/users/:id/role` | Asignar rol (administración) |
| GET | `/api/audit` | Últimas 30 acciones (administración) |

## Ejecución local

Requiere Node.js 24 (funciona desde Node 22.9 por `--env-file-if-exists`).

```
npm ci
cp .env.example .env    # la clave de OpenAI es opcional
npm start               # http://127.0.0.1:4174
npm test
```

Sin variables de Turso se usa SQLite en `data/demo.db`, que se crea con los datos demo en la primera solicitud. Para empezar de cero basta con borrar la carpeta `data`.

## Despliegue en Vercel

El proyecto es `materna-prototipo`. En Settings → Environment Variables deben estar `TURSO_DATABASE_URL` y `TURSO_AUTH_TOKEN` (sin ellas la función no arranca en Vercel), y opcionalmente `OPENAI_API_KEY` y `OPENAI_MODEL` (por defecto `gpt-4.1-mini`). La clave no debe ir en archivos del repositorio ni en el chat. `vercel.json` reescribe `/api/*` hacia la función, incluye `lib/**` y el worker de pdfjs, y fija las cabeceras de seguridad.

Al primer request después de desplegar se ejecutan las migraciones pendientes: la que actualiza la ficha de contenido que mencionaba solo a SURA, la que asigna una EPS de ejemplo a Luna y Elena, y la que mueve las fechas demo.

## Pruebas

`npm test` ejecuta 33 pruebas en tres archivos. `assistant.test.mjs` cubre el modo sin clave, el filtrado por EPS, las EPS sin sedes, la distinción entre preguntas de uso y de ubicación, la remisión ante síntomas y la llamada simulada al proveedor. `directory.test.mjs` valida la integridad del directorio. `handler.test.mjs` levanta el servidor sobre una base temporal y prueba registro con EPS, guardado de citas, preferencias, permisos por rol, el flujo de contenidos, borrado de registros y perfiles, renovación de sesión, fechas inválidas, errores de JSON y que los datos demo tengan eventos próximos.

La interfaz se revisó en Chrome en 1366×900 y 390×844 con los cuatro roles. La llamada real a OpenAI no está cubierta por las pruebas porque requiere una clave.

## Historial de correcciones

Versión de diciembre de 2026:

- Crear un registro fallaba siempre porque `INSERT INTO records` tenía 7 marcadores para 6 columnas.
- En pantallas de escritorio de 900 px o menos, el menú lateral ocultaba Permisos y Mi cuenta.
- Los registros cerrados seguían mostrando "Realizada" y "Cancelar", y no había forma de eliminar un registro o un perfil.
- La sesión vencía a los 15 minutos aunque se estuviera usando y sacaba al ingreso sin explicación.
- Cada cambio de vista se renderizaba dos veces porque cambiar el hash dispara `popstate`.
- Un fallo de base de datos al iniciar dejaba la solicitud colgada; una respuesta no JSON mostraba un error de sintaxis; dos avisos seguidos se ocultaban antes de tiempo; cerrar sesión con la sesión vencida dejaba una promesa rechazada.
- La fecha máxima de nacimiento usaba UTC y después de las 7 p. m. permitía el día siguiente.
- `style.css` importaba un `data:` que la CSP de producción bloquea.
- Las sesiones vencidas y los intentos fallidos de ingreso se acumulaban sin limpieza.
- El calendario mostraba "Diciembre De 2026" y partía los eventos letra por letra; la actividad mostraba la hora en UTC.
- Los datos demo estaban en octubre de 2026 y el Inicio aparecía sin eventos próximos.
- Los créditos decían "Sinisterra Obio" en lugar de "Sinisterra Orobio".
