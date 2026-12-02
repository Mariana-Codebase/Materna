# Materna

Materna acompaña a gestantes y a madres o cuidadoras de niñas y niños hasta los 12 años en Medellín. En un solo lugar se llevan las citas, vacunas, controles y actividades del embarazo de cada perfil, y se buscan las sedes maternas que publica cada EPS de la ciudad.

Es un prototipo académico, independiente de las EPS, y funciona solo con datos ficticios.

![Inicio de una gestante](docs/inicio.png)

![Sedes maternas de Savia Salud](docs/servicios.png)

## Qué se puede hacer

Una cuenta de gestante o de cuidadora crea perfiles y registra su agenda, con calendario, recordatorios de citas para hoy y mañana y estados de cada registro. En Servicios aparecen las sedes de SURA, Savia Salud, Nueva EPS, Salud Total y Coosalud, con el canal de contacto de Sanitas y del magisterio, filtrables por EPS y por tipo de servicio, y cualquier sede se puede pasar a una cita. El asistente responde dudas de uso y de ubicación de sedes; no da orientación clínica.

Hay además dos roles internos. Administración prepara fichas de contenido y gestiona usuarios. Revisión aprueba o devuelve las fichas antes de que se publiquen. Ninguno de los dos ve los datos de las familias.

## Probarlo

La pantalla de ingreso tiene una tarjeta por rol. Todas las cuentas usan la contraseña `admin123`.

| Rol | Correo |
|---|---|
| Gestante | luna@materna.demo |
| Madre / cuidadora | elena@materna.demo |
| Administración | admin@materna.demo |
| Revisión | revisor@materna.demo |

## Correr en local

Requiere Node.js 24.

```
npm ci
cp .env.example .env
npm start        # http://127.0.0.1:4174
npm test
```

Sin configuración usa SQLite en `data/demo.db` con los datos de ejemplo. Borrar esa carpeta deja la base como nueva.

| Variable | Para qué |
|---|---|
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | Base de datos en Vercel (obligatorias allí) |
| `OPENAI_API_KEY` | Activa el asistente con IA; sin ella responde en modo de guía local |
| `OPENAI_MODEL` | Opcional, por defecto `gpt-4.1-mini` |

## Datos de las EPS

Las EPS incluidas son las que enlaza la [Ruta Materno Perinatal de la Secretaría de Salud de Medellín](https://www.medellin.gov.co/es/secretaria-de-salud/subsecretaria-de-salud-publica/salud-sexual-y-reproductiva/servicios-de-salud-sexual-y-reproductiva/). Las sedes de SURA se leen de sus PDF oficiales cada seis horas, con una copia guardada por si fallan. Las de las demás EPS están en `lib/eps-medellin.json`, cada una con el enlace a la fuente de donde salió. Para actualizarlas se edita ese archivo y se corre `npm test`.

## Stack

Node.js sin framework, JavaScript sin dependencias en el frontend, libSQL (Turso en producción, SQLite en local), pdf.js para leer los PDF de SURA y la Responses API de OpenAI para el asistente. Se despliega en Vercel.

## Equipo

Mariana Sinisterra, Ana Sofía Suárez y Michael Colmenares.
