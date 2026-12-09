# Materna

Aplicación web para gestantes y para madres o cuidadoras de niñas y niños de 0 a 12 años en Medellín. Reúne en un solo lugar la agenda de citas, vacunas y controles de cada integrante de la familia, el directorio de sedes maternas que publica cada EPS de la ciudad, artículos de cuidado con fuente oficial y un asistente que orienta sobre el uso de la aplicación y la ubicación de servicios.

**Aplicación en línea:** https://materna-prototipo-blush.vercel.app

![Inicio de una gestante](docs/inicio.png)

## Contexto

Una gestante en Medellín necesita saber a qué sede ir para su control prenatal, dónde la atienden por urgencias y dónde será el parto, y esa respuesta depende de su EPS. Cada EPS publica su red en un formato distinto: SURA y Savia Salud en PDF, Nueva EPS en una página web, Salud Total en volantes y tablas, Coosalud en un artículo de su sitio. La Secretaría de Salud de Medellín reúne los enlaces de todas en su página de Ruta Materno Perinatal, pero la información sigue repartida en documentos que hay que abrir uno por uno.

Al mismo tiempo, el seguimiento de la familia (fechas de controles, vacunas aplicadas, citas reprogramadas) suele quedar en carnés de papel y en la memoria de quien cuida. Materna junta las dos cosas: el registro de la familia y la red de atención de su EPS, con la fuente de cada dato a la vista.

## Funcionalidades

| Módulo | Qué permite |
|---|---|
| Inicio | Ver los próximos eventos del perfil seleccionado, los recordatorios de citas de hoy y mañana y las fechas pasadas que siguen sin cerrar |
| Mis perfiles | Crear, seleccionar y eliminar perfiles gestantes e infantiles (0 a 12 años) |
| Agenda | Registrar citas con fecha, hora y sede, marcarlas como realizadas, reprogramarlas o cancelarlas, y verlas en un calendario mensual. Si dos citas pendientes de la misma cuenta quedan el mismo día con menos de una hora de diferencia, aunque sean de perfiles distintos, la aplicación avisa del cruce antes de guardar y lo marca en la agenda y en Inicio. Una cita con fecha pasada se puede guardar como registro realizado, previo aviso, y no se aceptan citas de hace más de un año |
| Embarazo | Registrar las semanas de gestación una sola vez y ver cómo avanzan solas: tamaño del bebé comparado con una fruta, un dato de su desarrollo, avance por trimestre y fecha probable de parto |
| Vacunas, Controles | Llevar el historial de ecografías, cursos, vacunas aplicadas y controles de crecimiento y desarrollo. En Vacunas cada perfil guarda la foto o el PDF de su carné de vacunación |
| Adjuntos | Adjuntar órdenes, resultados o fotos a cualquier cita o registro (PDF, JPG, PNG o WEBP, hasta 2,8 MB; las fotos grandes del celular se reducen en el navegador antes de subirlas) |
| Servicios | Buscar sedes maternas por EPS, tipo de servicio, nombre o dirección, abrir la fuente oficial, ubicarlas en el mapa y pasarlas a una cita |
| Contenidos | Leer artículos sobre signos de alarma, lactancia, alimentación, sueño seguro, vacunas, salud bucal, prevención de accidentes, controles y embarazo |
| Asistente | Preguntar por sedes ("¿dónde hacen control prenatal en Savia?") o por el uso de la aplicación |
| Mi cuenta | Cambiar nombre, EPS de referencia y contraseña |

Las medidas por semana (longitud y peso aproximados, de la semana 4 a la 40) vienen de la guía semana a semana de [Clínica Alemana](https://www.clinicaalemana.cl/maternidad-y-familia/semanas-del-embarazo/semana-20), con las frutas nombradas como se dicen en Colombia; están en `public/pregnancy.js`. La aplicación guarda la fecha de inicio que resulta de las semanas indicadas y calcula la semana actual y la fecha probable de parto (inicio más 280 días) cada vez que se abre.

La aplicación tiene cuatro roles. La gestante y la madre o cuidadora gestionan sus propios perfiles y registros. La administradora crea artículos, asigna roles y consulta la actividad. El revisor aprueba o devuelve los artículos antes de su publicación. Los roles internos no tienen acceso a perfiles ni registros de las familias, y los permisos se comprueban en el servidor en cada solicitud.

| Embarazo | Agenda |
|---|---|
| ![Semanas de gestación con el tamaño del bebé](docs/embarazo.png) | ![Agenda con calendario](docs/agenda.png) |
| **Sedes por EPS** | **Contenidos** |
| ![Directorio de Savia Salud](docs/servicios.png) | ![Artículos de cuidado](docs/contenidos.png) |
| **Asistente** | **En el celular** |
| ![Respuesta del asistente](docs/asistente.png) | <img src="docs/movil.png" alt="Inicio en el celular" width="260"> |

## Directorio de EPS

Las EPS incluidas son las que enlaza la [Ruta Materno Perinatal de la Secretaría de Salud de Medellín](https://www.medellin.gov.co/es/secretaria-de-salud/subsecretaria-de-salud-publica/salud-sexual-y-reproductiva/servicios-de-salud-sexual-y-reproductiva/).

| EPS | Sedes | Fuente | Actualización |
|---|---|---|---|
| EPS SURA | 33 | PDF de IPS básicas y de urgencias para maternas | En vivo |
| Savia Salud | 30 | PDF de la red prestadora materno perinatal 2025 | En vivo |
| Salud Total | 10 | PDF de la red de parto (2025) y volante de la ruta materna (2023) | En vivo la red de parto; el volante es fijo |
| Nueva EPS | 7 | Página de la red de control prenatal y ficha de urgencias obstétricas | Revisión manual |
| Coosalud | 2 | Página de la ruta de salud sexual en Medellín | Fija |
| Sanitas, Magisterio | – | Solo publican un canal de contacto | – |

Los documentos que las EPS reemplazan cuando cambia su red se descargan y se interpretan en el servidor cada seis horas: `lib/sura-parser.mjs` lee los PDF de SURA y `lib/sources.mjs` los de Savia y Salud Total, a partir de la posición de cada texto en la página. Si una fuente no responde, cambia de formato o de pronto trae menos de la mitad de las sedes, el directorio usa su copia guardada (`lib/eps-medellin.json`, `lib/sura-snapshot.json`) y Servicios indica qué fuentes están en vivo. La página de Nueva EPS bloquea las lecturas desde servidores, así que su red se revisa a mano con el lector `parseNuevaEpsPrenatal`. Cuando dos documentos de una misma EPS describen la misma clínica, se muestra una sola tarjeta con los servicios y las fuentes de ambos.

`npm run check-sources` compara cada fuente real con su copia guardada y lista las sedes que entraron o salieron. Una tarea de GitHub Actions lo ejecuta cada lunes y falla si alguna EPS cambió o retiró su documento.

## Asistente

Las preguntas sobre sedes se responden con el directorio, filtradas por la EPS que nombre la pregunta o por la EPS guardada en la cuenta. El asistente también orienta en salud a quien no conoce los nombres de las especialidades: dice qué especialista atiende cada órgano (los riñones, el nefrólogo), recomienda pedir cita de medicina general o pediatría ante un síntoma que no es urgente, y explica para qué se usa un medicamento, siempre aclarando que debe ordenarlo un médico y sin dar dosis. Las preguntas que describen señales de alarma (sangrado, dificultad para respirar, convulsiones, desmayo, que el bebé se mueva menos) reciben de inmediato la indicación de ir a urgencias o llamar a la línea 123, sin pasar por ningún modelo. El resto se envía a la API de Gemini (`generateContent`, modelo `gemini-3.5-flash-lite` por defecto) con las instrucciones de `lib/agent-context.mjs` y los datos del directorio; no se envían perfiles, registros ni datos de la cuenta. La respuesta se valida con un esquema JSON y solo se muestran fuentes que existan en el directorio. Sin `GEMINI_API_KEY` el asistente funciona como guía local y la interfaz lo indica. El código también acepta la Responses API de OpenAI (`OPENAI_API_KEY`, con `store:false`) si se prefiere ese proveedor.

## Arquitectura

```mermaid
flowchart LR
  U[Navegador<br>public/app.js] -->|/api/*| H[Función de Vercel<br>lib/handler.mjs]
  H --> DB[(libSQL<br>Turso · SQLite local)]
  H --> D[Directorio<br>lib/directory.mjs]
  D --> P1[PDF SURA]
  D --> P2[PDF Savia Salud]
  D --> P3[PDF Salud Total]
  D --> C[Copias guardadas<br>eps-medellin.json]
  H --> A[Asistente<br>lib/assistant.mjs]
  A --> O[API de Gemini]
  G[GitHub Actions semanal] --> S[check-sources]
  S --> P1 & P2 & P3
```

| Capa | Tecnología |
|---|---|
| Interfaz | HTML, CSS y JavaScript sin frameworks ni dependencias |
| Servidor | Node.js 24, una sola función HTTP desplegada en Vercel |
| Datos | libSQL: Turso en producción, SQLite en local |
| Documentos | pdf.js para leer los PDF de las EPS |
| Asistente | API de Gemini (`gemini-3.5-flash-lite` por defecto), con OpenAI como alternativa |
| Pruebas | `node:test`, sin dependencias adicionales |

<details>
<summary>Estructura del repositorio</summary>

```
api/handler.mjs            Entrada de la función de Vercel
lib/handler.mjs            Rutas, sesiones, permisos, migraciones y datos iniciales
lib/storage.mjs            Cliente libSQL
lib/directory.mjs          Directorio unificado, caché y estado de cada fuente
lib/sources.mjs            Lectores de Savia, Salud Total y Nueva EPS; unión de sedes
lib/sura-parser.mjs        Lector de los PDF de SURA
lib/eps-medellin.json      EPS, fuentes y copias guardadas de sus sedes
lib/articles.mjs           Artículos de cuidado con su fuente
lib/demo-history.mjs       Historial de las cuentas de prueba
lib/demo-files/            Documentos y carnés adjuntos a ese historial
lib/assistant.mjs          Respuestas locales y llamada a Gemini u OpenAI
lib/agent-context.mjs      Instrucciones del asistente
public/                    index.html, app.js, style.css, logo.svg
public/pregnancy.js        Tamaño aproximado del bebé por semana, con su comparación
scripts/check-sources.mjs  Comparación de fuentes reales con las copias
tests/                     Pruebas y muestras reales de los documentos de las EPS
```
</details>

<details>
<summary>Modelo de datos</summary>

| Tabla | Contenido |
|---|---|
| `users`, `user_roles`, `user_prefs` | Cuentas, rol y EPS de referencia |
| `sessions` | Sesiones activas, renovadas con cada solicitud |
| `members` | Perfiles gestantes e infantiles de cada cuenta y, en los gestantes, la fecha de inicio de la gestación |
| `records` | Citas, vacunas, controles y registros del embarazo |
| `contents` | Artículos y su estado de revisión |
| `audit` | Registro de acciones relevantes |
| `assistant_limits` | Límite de consultas por hora al asistente |
| `attachments`, `attachment_chunks` | Archivos adjuntos y carnés de vacunación, guardados en trozos de 512 KB |
| `migrations` | Migraciones aplicadas |

Las migraciones son idempotentes y se registran por nombre, de modo que un despliegue nuevo actualiza la base de producción sin pasos manuales.
</details>

<details>
<summary>API</summary>

| Método | Ruta | Uso |
|---|---|---|
| POST | `/api/register`, `/api/login`, `/api/logout` | Registro, ingreso y salida |
| GET | `/api/eps` | Lista pública de EPS |
| GET, PUT | `/api/me` | Usuario actual y cambio de nombre |
| PUT | `/api/me/eps`, `/api/me/password` | EPS de referencia y contraseña |
| GET, POST | `/api/members` | Perfiles de la cuenta |
| DELETE | `/api/members/:id` | Eliminar un perfil y sus registros |
| PUT | `/api/members/:id/gestation` | Guardar semanas y días de gestación |
| GET, POST | `/api/records` | Registros de un perfil |
| PUT, DELETE | `/api/records/:id` | Cambiar fecha, hora o estado, eliminar (responde 409 si la hora se cruza con otra cita) |
| GET, POST | `/api/attachments` | Listar los archivos de un perfil y subir uno nuevo |
| GET, DELETE | `/api/attachments/:id` | Ver o descargar un archivo, quitarlo |
| GET | `/api/directory` | Directorio de EPS y estado de las fuentes |
| GET, POST | `/api/assistant/status`, `/api/assistant` | Asistente |
| GET, POST, PUT | `/api/contents`, `/api/contents/:id` | Artículos y flujo de revisión |
| GET, PUT | `/api/users`, `/api/users/:id/role`, `/api/audit` | Administración |
</details>

## Seguridad y privacidad

Las contraseñas se guardan con scrypt y sal. La sesión usa una cookie `HttpOnly` y `SameSite=Strict`, se cierra tras 15 minutos sin actividad, y cambiar la contraseña cierra las demás sesiones. Los intentos de ingreso se limitan a cinco cada 15 minutos por correo. Las solicitudes de escritura verifican el origen, todas las consultas a la base de datos son parametrizadas, la interfaz escapa todo el contenido y el servidor envía cabeceras CSP, `nosniff` y `no-referrer`. Cada cuenta solo puede ver y modificar sus propios perfiles, registros y archivos. Los adjuntos se guardan en la base de datos, se aceptan solo si su contenido corresponde de verdad a un PDF o una imagen JPG, PNG o WEBP, y se sirven sin caché; al eliminar un registro o un perfil se borran también sus archivos.

Materna no se conecta a los sistemas de las EPS ni guarda historias clínicas. Registrar una cita no la solicita ni la confirma con la EPS.

## Cómo ejecutarlo

Requiere Node.js 24.

```
npm ci
cp .env.example .env
npm start        # http://127.0.0.1:4174
```

Sin más configuración usa SQLite en `data/demo.db` con las cuentas de prueba. Borrar la carpeta `data` deja la base como nueva.

| Variable | Uso |
|---|---|
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | Base de datos en Vercel; obligatorias en producción |
| `GEMINI_API_KEY` | Activa el asistente con IA (clave de Google AI Studio) |
| `GEMINI_MODEL` | Opcional; por defecto `gemini-3.5-flash-lite` |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | Alternativa a Gemini; se usan solo si no hay `GEMINI_API_KEY` |

Cuentas de prueba, todas con la contraseña `admin123`:

| Rol | Correo | Datos |
|---|---|---|
| Gestante | luna@materna.demo | Embarazo en el tercer trimestre con todo su seguimiento prenatal (controles, laboratorios y ecografías con sus informes en PDF, vacuna Tdap, curso de preparación), EPS SURA, y su hijo Tomás de 4 años con esquema de vacunación, carné, controles y un resultado de tamizaje visual |
| Madre / cuidadora | elena@materna.demo | Tres hijos de 8 meses, 3 y 9 años, Savia Salud, cada uno con su historial de vacunas, carné de vacunación, controles de crecimiento y citas |
| Administradora | admin@materna.demo | Gestión de artículos y usuarios, con más familias registradas y su actividad reciente |
| Revisor | revisor@materna.demo | Un artículo pendiente de revisión |

El historial se calcula a partir de la fecha de nacimiento de cada niña o niño y del inicio de la gestación, así que las fechas siguen siendo coherentes cuando se crea una base nueva. Las vacunas siguen el esquema del PAI, incluido el adelanto de dosis que hizo MinSalud en 2025 por la tosferina (Sara, nacida en 2026, lo tiene). Los informes, órdenes y carnés adjuntos son documentos generados para la demostración, sin nombre ni marca de ninguna IPS.

## Pruebas

```
npm test
npm run check-sources
```

`npm test` ejecuta 53 pruebas. Las del directorio leen muestras reales de los documentos de Savia, Salud Total y Nueva EPS y comprueban que el lector produzca exactamente las sedes guardadas, que rechace documentos rediseñados y que una fuente caída o incompleta no reemplace la copia. Las del asistente cubren el filtrado por EPS, las EPS sin sedes, la respuesta inmediata ante señales de alarma, la orientación en salud y la llamada a Gemini y a OpenAI con respuestas simuladas. Las del servidor levantan la aplicación sobre una base temporal y recorren registro, ingreso, perfiles, registros, permisos por rol, el flujo de revisión de artículos, el cambio de contraseña, la renovación de sesión y el registro de semanas de gestación la detección de cruces de horario entre citas y los archivos adjuntos (tipos permitidos, límites y acceso solo de la dueña).

## Despliegue

El repositorio está conectado a Vercel: cada push a `main` despliega a producción. Las variables de entorno se configuran en Settings → Environment Variables del proyecto `materna-prototipo`. Al recibir la primera solicitud, el servidor aplica las migraciones pendientes.

## Alcance

Materna es una herramienta de organización y orientación. No diagnostica, no interpreta exámenes ni indica dosis o tratamientos, y el asistente no reemplaza la atención profesional. El directorio muestra la red que cada EPS publica; la sede que le corresponde a cada afiliada la asigna su EPS. Sanitas y el régimen del magisterio no publican sedes, por lo que solo aparece su canal de contacto. La recuperación de contraseña por correo y las notificaciones fuera de la aplicación quedan fuera de esta versión.

## Equipo

Mariana Sinisterra, Ana Sofía Suárez y Michael Colmenares.
