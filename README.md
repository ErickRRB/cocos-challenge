# Cocos Challenge

API REST para consultar el portfolio, buscar acciones y enviar órdenes de compra o venta. Usa Node.js 22, TypeScript, Fastify, TypeORM, PostgreSQL 17 y `decimal.js`. El ejercicio funciona sin autenticación y utiliza datos de ejemplo.

## Ejecutar con Docker Compose

Necesitás Git, Docker con el motor de Linux activo y Compose v2. Desde un directorio vacío, cloná el repositorio. Si ya tenés el proyecto, empezá en la raíz y ejecutá solo los comandos de Docker.

```sh
git clone https://github.com/ErickRRB/cocos-challenge.git
cd cocos-challenge
docker compose --env-file .env.example up --build -d --wait
docker compose --env-file .env.example ps
```

La API escucha en `http://127.0.0.1:3000` y PostgreSQL en `127.0.0.1:5433`. El archivo `.env.example` solo define puertos. Los servicios usan la configuración de desarrollo de `compose.yaml` y no necesitan una cuenta de Neon. Las credenciales de Compose son exclusivamente locales.

Al crear un volumen vacío, PostgreSQL carga [el SQL de Cocos](db/database.sql) y [el esquema auxiliar](db/idempotency.sql). Si conservás un volumen de la versión inicial del proyecto que solo tiene las cuatro tablas originales, ejecutá una vez este comando después del arranque. Es seguro repetirlo.

```sh
docker compose --env-file .env.example exec -T db psql -U cocos -d cocos -v ON_ERROR_STOP=1 -f /docker-entrypoint-initdb.d/02-idempotency.sql
```

## Probar la API

Abrí [examples/cocos.http](examples/cocos.http) en REST Client y ejecutá las solicitudes en orden. El archivo incluye un reintento, un conflicto de clave, una venta pendiente, un rechazo y una acción sin cotización. También podés probar con curl desde Bash o PowerShell 7. En Windows usá `curl.exe` si tu terminal tiene un alias para `curl`.

```sh
curl -i http://127.0.0.1:3000/users/1/portfolio
curl -i "http://127.0.0.1:3000/instruments?query=pamp"
curl -i -H "Content-Type: application/json" -H "Idempotency-Key: demo-pamp-001" -d '{"instrumentId":47,"side":"BUY","type":"MARKET","amount":"10000.00"}' http://127.0.0.1:3000/users/1/orders
```

Con los datos originales, el usuario 1 tiene $889.756 de patrimonio y $627.500 disponibles. La compra toma 10 PAMP a $925,85 y deja $618.241,50 disponibles. Repetí el último comando y comprobá que el identificador se mantiene y la cabecera `Idempotency-Replayed` vale `true`.

Cada orden registrada devuelve `201`. Consultá `status` para distinguir `FILLED`, `NEW` y `REJECTED`. Una clave es opcional y pertenece a un usuario. Reutilizarla con otras instrucciones devuelve `409`. Sin clave, cada envío se procesa por separado. Los [contratos HTTP](docs/contratos-api.md) detallan los campos y errores.

Para detener la aplicación conservando los datos y las claves, ejecutá el siguiente comando.

```sh
docker compose --env-file .env.example down
```

## Desarrollar con Node.js

Usar Node.js 22.13 o posterior de la rama 22 y npm. Si la API ya corre en Docker, detenerla antes de usar el mismo puerto con Node.

```sh
npm ci
npm run compose -- up -d --wait db
npm run dev
```

El servidor local se conecta de forma predeterminada a `cocos` en el puerto 5433. Se pueden definir `DATABASE_URL`, `HOST` y `PORT` en el entorno del proceso. Al cambiar el puerto publicado de PostgreSQL, ajustar también `DATABASE_URL`. El archivo privado `.env` queda fuera de Git y del contexto de construcción.

## Verificar el proyecto

| Comando           | Alcance                                                    |
| ----------------- | ---------------------------------------------------------- |
| `npm run check`   | Tipos, ESLint, Prettier, pruebas unitarias y compilación   |
| `npm test`        | Vitest sin una base de datos                               |
| `npm run test:db` | Integración y pruebas funcionales con PostgreSQL en Docker |
| `npm run lint`    | ESLint con reglas de TypeScript                            |
| `npm run format`  | Aplicar Prettier                                           |
| `npm run build`   | Compilar a `dist/`                                         |
| `npm start`       | Ejecutar la compilación                                    |

Para ejecutar todos los controles con Node.js y Docker, corré `npm ci`, `npm run check` y `npm run test:db`. Este comando también permite ejecutar las pruebas de base de datos solo con Docker.

```sh
docker compose --env-file .env.example -p cocos-challenge-test --profile test up --build --abort-on-container-exit --exit-code-from tests db-test tests
```

Las pruebas comparan la respuesta del portfolio con los cálculos del usuario 1. Los casos que escriben copian sus movimientos a cuentas independientes. Dos instancias de Fastify con pools separados compiten por pesos y acciones y procesan reintentos simultáneos. Una prueba provoca a propósito un error de PostgreSQL por longitud de clave para verificar que se deshaga también la orden. Es esperable ver ese mensaje en los logs de la base de pruebas.

El comando `npm run test:db` usa el proyecto de Compose `cocos-challenge-test`. Su base `cocos_test` carga el mismo SQL en memoria, sin publicar puertos ni compartir almacenamiento con desarrollo. Al terminar las pruebas, los contenedores se detienen y los datos efímeros se descartan.

## Documentación

- [Decisiones de negocio](docs/decisiones-de-negocio.md)
- [Portfolio de referencia y escenarios de prueba](docs/portfolio-usuario-1.md)
- [Estructura y decisiones técnicas](docs/estructura-propuesta.md)
- [Contratos HTTP](docs/contratos-api.md)
