# Cocos Challenge

[**Probar la demo online**](https://cocos-challenge-demo.eriickramiirez.workers.dev/)

La demo ejecuta las mismas rutas de Fastify, consultas y transacciones de TypeORM que la API local, con una base PostgreSQL exclusiva para pruebas. Cada sesión empieza con el portfolio del usuario 1. Buscá un activo, enviá una orden y revisá su estado en **Órdenes**. **Reiniciar demo** vuelve a los datos originales. Las operaciones son simuladas y solo afectan a tu sesión.

API REST para consultar el portfolio, buscar acciones y enviar órdenes de compra o venta. Usa Node.js 22, TypeScript, Fastify, TypeORM, PostgreSQL 17 y `decimal.js`. Funciona sin autenticación, según la [consigna](https://github.com/cocoscap/cocos-challenge/blob/main/backend-challenge.md).

## Ejecutar con Docker Compose

El proyecto requiere Git, Docker en modo Linux y Compose v2.

```sh
git clone https://github.com/ErickRRB/cocos-challenge.git
cd cocos-challenge
docker compose --env-file .env.example up --build -d --wait
docker compose --env-file .env.example ps
```

La API escucha en `http://127.0.0.1:3000` y PostgreSQL en `127.0.0.1:5433`. Los puertos se configuran en `.env.example`. Al crear el volumen, PostgreSQL carga los [datos de ejemplo](db/database.sql) y el [esquema de idempotencia](db/idempotency.sql).

## Probar la API

Ejecutá las solicitudes de [REST Client](examples/cocos.http) en orden o probá estos comandos con curl.

```sh
curl -i http://127.0.0.1:3000/users/1/portfolio
curl -i "http://127.0.0.1:3000/instruments?query=pamp"
curl -i -H "Content-Type: application/json" -H "Idempotency-Key: demo-pamp-001" -d '{"instrumentId":47,"side":"BUY","type":"MARKET","amount":"10000.00"}' http://127.0.0.1:3000/users/1/orders
```

El [usuario 1](docs/portfolio-usuario-1.md) parte de un patrimonio de **$889.756** y tiene **$627.500 disponibles**. La compra por $10.000 se ejecuta por 10 PAMP a $925,85 y deja $618.241,50 disponibles. Repetí el último comando con la misma clave para verificar que la respuesta conserva el identificador de la orden y devuelve `Idempotency-Replayed: true`.

Para detener los servicios y conservar los datos, ejecutá `docker compose --env-file .env.example down`.

## Pruebas

Este comando ejecuta las pruebas funcionales y de integración solo con Docker.

```sh
docker compose --env-file .env.example -p cocos-challenge-test --profile test up --build --abort-on-container-exit --exit-code-from tests db-test tests
```

Las pruebas usan un PostgreSQL efímero y copian los movimientos del usuario 1 a cuentas independientes. El [caso de reversión de la transacción](test/functional/idempotency.test.ts) provoca deliberadamente el error `value too long for type character varying(128)` para comprobar que, si falla el registro de la clave, tampoco se guarda la orden.

## Desarrollo local

Usá Node.js 22 (a partir de 22.13) y npm. Desde la raíz del proyecto podés instalar las dependencias y ejecutar todos los controles.

```sh
npm ci
npm run check
npm run test:db
```

`npm run check` valida tipos, lint y formato, ejecuta las pruebas unitarias y compila la aplicación. `npm run test:db` ejecuta las pruebas con PostgreSQL en Docker.

Para desarrollar con recarga automática, dejá solo PostgreSQL en Docker. Si la API ya está en ejecución, detenela primero para liberar el puerto 3000.

```sh
npm run compose -- stop api
npm run compose -- up -d --wait db
npm run dev
```

El proceso de Node acepta `DATABASE_URL`, `HOST` y `PORT`. Si cambiás el puerto local de PostgreSQL, ajustá también `DATABASE_URL`.

<details>
<summary>Actualizar un volumen que solo contiene las cuatro tablas originales</summary>

Con el servicio `db` en ejecución, instalá el esquema auxiliar una vez. El comando conserva los datos existentes.

```sh
docker compose --env-file .env.example exec -T db psql -U cocos -d cocos -v ON_ERROR_STOP=1 -f /docker-entrypoint-initdb.d/02-idempotency.sql
```

</details>

## Documentación

- [Contratos HTTP](docs/contratos-api.md)
- [Reglas de negocio](docs/decisiones-de-negocio.md)
- [Cálculos y casos de prueba del usuario 1](docs/portfolio-usuario-1.md)
- [Arquitectura del proyecto](docs/arquitectura.md)
- [Implementación y pruebas de la demo](demo/README.md)

<https://chatgpt.com/s/cx_6b204b21ae7c8191b0ed3ae041a64f98>

<https://chatgpt.com/s/cx_6b204b3bb9a08191b8742a0fd118f7ae>
