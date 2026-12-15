# Demo de portfolio

[Probar en Cloudflare](https://cocos-challenge-demo.eriickramiirez.workers.dev/)

El [Worker](worker/index.ts) inicia la [misma API Fastify](../src/app.ts) que el servidor de Node. Para verificarlo, abrí la pestaña Red del navegador, buscá PAMP y enviá una orden. Las respuestas de las tres rutas incluyen `X-Demo-Backend: Fastify / TypeORM / PostgreSQL`.

| Operación                  | Ruta en la demo                   |
| -------------------------- | --------------------------------- |
| Consultar la cuenta        | `GET /api/users/1/portfolio`      |
| Buscar por ticker o nombre | `GET /api/instruments?query=pamp` |
| Enviar una orden           | `POST /api/users/1/orders`        |

El Worker quita el prefijo `/api` y resuelve la cuenta de la sesión antes de entregar la solicitud a Fastify. Las rutas de catálogo inicial e historial son exclusivas de la interfaz. Para probar otros usuarios o modificar los datos de mercado, usá [Docker Compose](../README.md#ejecutar-con-docker-compose).

## Datos y aislamiento

La pestaña conserva una clave aleatoria en `sessionStorage` que envía como `X-Demo-Session`. Hasta la primera solicitud de orden, cada visitante consulta la misma cuenta de referencia de solo lectura. Al recibir el primer envío, PostgreSQL crea una copia de los 11 movimientos bajo un bloqueo por sesión. La ruta mantiene el alias `1` y las respuestas muestran el identificador interno de la copia.

Cada solicitud obtiene una conexión de TypeORM mediante Hyperdrive sin caché de consultas. Las escrituras se realizan en una base PostgreSQL de Supabase exclusiva para la demo. El bloqueo de cuenta, las validaciones y el registro de idempotencia siguen el [flujo de la API local](../docs/arquitectura.md).

Cada sesión admite 100 órdenes nuevas, incluidos los rechazos. Reiniciar la demo genera una sesión nueva. Una tarea horaria elimina las copias con más de 24 horas de inactividad de escritura. El historial de la antigua demo SQLite no se migra.

## Prueba local de la interfaz

Con Node.js 22.23 o posterior de la rama 22 y Docker, desde la raíz del repositorio:

```sh
npm ci
POSTGRES_PORT=55489 docker compose --env-file .env.example -p cocos-demo-eval up -d --wait db
docker compose --env-file .env.example -p cocos-demo-eval exec -T db psql -v ON_ERROR_STOP=1 -U cocos -d cocos < demo/sessions.sql
cd demo
npm ci
npm run check
npm run dev
```

Los comandos del ejemplo usan Bash. Abrí [la interfaz local](http://127.0.0.1:5173). En otra terminal desde `demo/`, ejecutá `npx playwright install chromium` y `npm test`. Para usar Edge instalado definí `PW_CHANNEL=msedge`. La variable `DEMO_URL` permite probar una instancia publicada.

## Publicación

Usá una base vacía exclusiva para la demo. Cargá [los datos originales](../db/database.sql), [la tabla de idempotencia](../db/idempotency.sql) y [el esquema de sesiones](sessions.sql), en ese orden. En Supabase, creá un rol de conexión restringido llamado `cocos_demo_app` y aplicá [los permisos](permissions.sql). Configurá Hyperdrive con ese rol y la caché desactivada. Desde esta carpeta ejecutá `HYPERDRIVE_ID=<id> npm run deploy` reemplazando el marcador por el identificador del recurso. La interfaz no necesita claves de Supabase.
