# Materna: sedes SURA y asistente

## Activación de IA
En Vercel, abre el proyecto `materna-prototipo` → Settings → Environment Variables.
Añade `OPENAI_API_KEY` para el entorno que vayas a usar y vuelve a desplegar.
El modelo predeterminado es `gpt-4.1-mini`; `OPENAI_MODEL` es opcional.
La cuenta de API necesita saldo y acceso al modelo. No pongas la clave en archivos públicos ni en el chat.
Conserva `TURSO_DATABASE_URL` y `TURSO_AUTH_TOKEN`, que ya usa la aplicación.

## Directorio
Consulta dos PDF enlazados por https://epssura.com/dir-medico:
- IPS básicas para consulta de maternas: 29 registros de Medellín en la copia inicial.
- IPS con urgencias para maternas: 4 registros de Medellín en la copia inicial.

El servidor intenta consultar ambas fuentes y conserva el resultado durante seis horas por instancia.
Si falla una fuente, usa el último resultado completo en memoria o la copia incluida y señala el uso de datos guardados. Reintenta tras cinco minutos. La fecha mostrada es de consulta, no de actualización del documento.
No es el directorio completo de SURA. No se inventan horarios, teléfonos ausentes, cobertura individual ni disponibilidad. Se conserva el municipio publicado por SURA y se señalan los registros PAC. Los enlaces al mapa son búsquedas, no coordenadas verificadas.
El extractor valida las columnas conocidas y una cantidad mínima de registros; cambios de diseño del PDF requieren revisar el extractor y la copia incluida.

## Agente
`lib/agent-context.mjs` contiene el contexto editable y las funciones reales del prototipo.
La conexión usa Responses API de OpenAI con `store:false`, sin historial ni datos de perfiles o registros. Esto no implica retención cero por parte del proveedor.
El usuario autoriza el envío de su pregunta en la interfaz. Debe utilizar ejemplos ficticios sin datos personales.
Las consultas reconocidas de sedes y ciertos términos clínicos se responden localmente. Las demás reciben el contexto de Materna y las fuentes disponibles. Sin clave, la interfaz indica guía local; no simula una IA activa.
Las reglas y el prompt no constituyen un filtro clínico validado. No usar como herramienta clínica ni como diagnóstico, triaje o prescripción.
Hay un límite compartido y persistente de 100 consultas por hora para el prototipo. Las respuestas del proveedor tienen timeout y validación de formato; los errores no incluyen la clave.

## Ejecución local
Requiere Node.js 24. Ejecuta `npm ci`, copia `.env.example` a `.env`, configura la clave y ejecuta `npm start`.
Sin Turso se utiliza SQLite local con datos ficticios. El acceso inicial conserva las cuentas de demostración existentes.
Pruebas: `npm test`.

## Comprobaciones realizadas
Pruebas automáticas del modo sin clave, consulta de sede, límites de orientación, payload al proveedor, fuentes admitidas y errores de API.
Pruebas de autenticación, permisos, validación de longitud, directorio y acceso a contenidos.
La prueba real de generación requiere una clave válida; las pruebas del proveedor usan respuestas simuladas.

Documentación de API: https://developers.openai.com/api/docs/guides/migrate-to-responses

## Mejoras de uso
El inicio separa próximos eventos y fechas pasadas pendientes de revisar, con accesos a cada módulo. El calendario navega por meses y vuelve a hoy. Desde Servicios se puede prellenar la sede de una cita. El formulario bloquea el botón durante el guardado para evitar envíos duplicados. Se mejoró el foco de teclado y se respeta la preferencia de movimiento reducido.

## Recordatorios en la aplicación
Al entrar en Inicio o Agenda, Materna muestra las citas programadas o reprogramadas para hoy y mañana del perfil seleccionado. Se actualizan con los registros de la agenda. Los avisos solo se ven mientras la aplicación está abierta; no son notificaciones del navegador ni mensajes de correo. No requieren configuración externa.
