# Materna: sedes maternas de las EPS de Medellín y asistente

## Activación de IA
En Vercel, abre el proyecto `materna-prototipo` → Settings → Environment Variables.
Añade `OPENAI_API_KEY` para el entorno que vayas a usar y vuelve a desplegar.
El modelo predeterminado es `gpt-4.1-mini`; `OPENAI_MODEL` es opcional.
La cuenta de API necesita saldo y acceso al modelo. No pongas la clave en archivos públicos ni en el chat.
Conserva `TURSO_DATABASE_URL` y `TURSO_AUTH_TOKEN`, que ya usa la aplicación.

## Directorio de EPS
El índice es la página de la Secretaría de Salud de Medellín sobre la Ruta Materno Perinatal, que enlaza la oferta de cada EPS que opera en la ciudad: SURA, Savia Salud, Nueva EPS, Salud Total, Sanitas, Coosalud y el régimen del magisterio (Sumimedical). El Decreto 0182 de 2026, que reducía las EPS autorizadas en Medellín, fue suspendido por el Consejo de Estado en mayo de 2026, así que Sanitas y Coosalud siguen en la lista.

`lib/directory.mjs` une dos fuentes:
- SURA: los dos PDF de maternas (consulta y urgencias) se descargan y se interpretan en el servidor con `lib/sura-parser.mjs`, con caché de seis horas y copia guardada en `lib/sura-snapshot.json` si la descarga falla. Son 33 registros en la copia actual.
- Las demás EPS: `lib/eps-medellin.json`, transcrito a mano el 1 de diciembre de 2026 desde la fuente oficial de cada una. Cada sede guarda su EPS, servicios normalizados, el texto del servicio tal como lo publica la fuente y el identificador de la fuente. Savia Salud: 30 sedes (PDF de red materno perinatal 2025). Nueva EPS: 6 sedes de control prenatal y 1 de urgencias obstétricas (páginas sin fecha). Salud Total: 7 sedes de atención prenatal (2023) y 3 de atención del parto (2025). Coosalud: 2 IPS por régimen, sin dirección publicada. Sanitas y magisterio: solo canal de contacto, porque la Alcaldía no enlaza un listado de sedes.

Servicios usados para filtrar: consulta materna, urgencias maternas, atención del parto, ayudas diagnósticas y procedimientos quirúrgicos. La equivalencia con las categorías de cada EPS está en el campo `published` de cada sede (por ejemplo, la "Atención inmediata" de Savia se muestra como urgencias maternas).

Para actualizar una EPS, edita su bloque en `lib/eps-medellin.json`, cambia `reviewedAt` y ejecuta `npm test`; las pruebas validan EPS, fuentes, servicios, identificadores y conteos esperados.

Límites que la interfaz deja explícitos: cada EPS asigna una IPS primaria, así que la lista no confirma que una sede corresponda a una afiliada; algunas fuentes son de años anteriores o no tienen fecha; no se inventan horarios, teléfonos ni direcciones ausentes. Se excluyó la sede "Plaza Beillin" de Virrey Solís porque su dirección parece estar en Bello. Los enlaces al mapa son búsquedas, no coordenadas verificadas.

## EPS de referencia
Las cuentas de gestante y madre/cuidadora pueden indicar su EPS al registrarse, en Mi cuenta o desde Servicios ("Guardar como mi EPS"). Se guarda en la tabla `user_prefs` y solo se usa para filtrar Servicios y las respuestas del asistente. No verifica afiliación. Endpoints: `GET /api/eps` (público) y `PUT /api/me/eps`.

## Agente
`lib/agent-context.mjs` contiene el contexto editable y las funciones reales del prototipo.
La conexión usa Responses API de OpenAI con `store:false`, sin historial ni datos de perfiles o registros. Esto no implica retención cero por parte del proveedor.
El usuario autoriza el envío de su pregunta en la interfaz. Debe utilizar ejemplos ficticios sin datos personales.
Las consultas reconocidas de sedes y ciertos términos clínicos se responden localmente, filtradas por la EPS que nombre la pregunta o, si no nombra ninguna, por la EPS guardada en la cuenta. Las demás reciben el contexto de Materna y las fuentes disponibles. Sin clave, la interfaz indica guía local; no simula una IA activa.
Las reglas y el prompt no constituyen un filtro clínico validado. No usar como herramienta clínica ni como diagnóstico, triaje o prescripción.
Hay un límite compartido y persistente de 100 consultas por hora para el prototipo. Las respuestas del proveedor tienen timeout y validación de formato; los errores no incluyen la clave.

## Ejecución local
Requiere Node.js 24. Ejecuta `npm ci`, copia `.env.example` a `.env`, configura la clave y ejecuta `npm start`.
Sin Turso se utiliza SQLite local con datos ficticios. El acceso inicial conserva las cuentas de demostración existentes.
Pruebas: `npm test`.

## Comprobaciones realizadas
Pruebas automáticas del modo sin clave, consulta de sede por EPS, integridad del directorio, registro con EPS, guardado de citas, límites de orientación, payload al proveedor, fuentes admitidas y errores de API.
Pruebas de autenticación, permisos, validación de longitud, directorio y acceso a contenidos.
La prueba real de generación requiere una clave válida; las pruebas del proveedor usan respuestas simuladas.

Documentación de API: https://developers.openai.com/api/docs/guides/migrate-to-responses

## Mejoras de uso
El inicio separa próximos eventos y fechas pasadas pendientes de revisar, con accesos a cada módulo. El calendario navega por meses y vuelve a hoy. Desde Servicios se puede prellenar la sede de una cita. El formulario bloquea el botón durante el guardado para evitar envíos duplicados. Se mejoró el foco de teclado y se respeta la preferencia de movimiento reducido.

## Recordatorios en la aplicación
Al entrar en Inicio o Agenda, Materna muestra las citas programadas o reprogramadas para hoy y mañana del perfil seleccionado. Se actualizan con los registros de la agenda. Los avisos solo se ven mientras la aplicación está abierta; no son notificaciones del navegador ni mensajes de correo. No requieren configuración externa.

## Correcciones
Crear un registro en Agenda, Vacunas, Controles o Embarazo fallaba porque la consulta `INSERT INTO records` tenía 7 marcadores para 6 columnas. Está corregido y cubierto por `tests/handler.test.mjs`.
Otras correcciones de esta versión: si fallaba la base de datos al iniciar, la solicitud quedaba colgada porque la siembra corría fuera del manejo de errores; cada cambio de vista se renderizaba dos veces, porque cambiar el hash dispara `popstate`; una respuesta no JSON del servidor (un 5xx de Vercel, por ejemplo) mostraba un error de sintaxis en vez de un mensaje claro; dos avisos seguidos se ocultaban antes de tiempo; cerrar sesión con la sesión vencida dejaba una promesa rechazada; la fecha máxima de nacimiento usaba UTC y después de las 7 p. m. permitía el día siguiente; `style.css` importaba un `data:` que la CSP de producción bloquea; las sesiones vencidas y los intentos fallidos de ingreso se acumulaban sin limpieza; y "¿Dónde registro una cita?" se trataba como búsqueda de sedes.
