# Arquitectura del proyecto

La API organiza el código por operación. [Portfolio](../src/portfolio/get-portfolio.ts) y [órdenes](../src/orders/place-order.ts) usan la misma [función de cálculo de cuenta](../src/account/account-state.ts). Así, los pesos y las acciones que el usuario ve disponibles se calculan con las mismas reglas que se aplican al validar una orden.

## Estado de cuenta y precios

La tabla `orders` es la fuente del saldo, las reservas y el costo promedio. El [historial](../src/db/account-queries.ts) se procesa por `datetime` y, en caso de empate, por `id`. El esquema original no distingue la fecha de ejecución de la fecha de creación. Reconstruir la cuenta evita mantener saldos duplicados, a cambio de leer más filas a medida que crece el historial del usuario.

El portfolio usa `REPEATABLE READ` para que las consultas de movimientos y precios vean la misma versión de la base. La [consulta de cotizaciones](../src/db/market-queries.ts) obtiene el cierre más reciente de cada instrumento en una sola consulta SQL. Si hay dos registros para la misma fecha, prevalece el de mayor `id`. El `LEFT JOIN LATERAL` conserva los instrumentos sin precio, tanto en la búsqueda como en la valuación.

La [valuación](../src/portfolio/valuation.ts) se calcula por separado. Una orden solo requiere los recursos de la cuenta y el precio aplicable al instrumento solicitado. Por eso la falta de cotización de otra posición puede impedir calcular el patrimonio sin bloquear la operación.

## Validación y precisión monetaria

[Fastify](../src/app.ts) valida los campos y tipos con JSON Schema. Exige precios en formato de texto para evitar que el análisis del JSON introduzca errores de punto flotante. La [evaluación de la orden](../src/orders/evaluate-order.ts) comprueba la cotización y los recursos dentro de la transacción, cuando ya dispone de los datos de la cuenta.

Los importes llegan desde PostgreSQL como texto. `decimal.js` calcula saldos, reservas y valores de mercado. El costo promedio puede ser un decimal periódico, por lo que `fraction.js` conserva el cociente exacto mientras se actualiza la posición y se calculan los rendimientos. El [redondeo a dos decimales](../src/account/money.ts) se aplica al presentar cada resultado, con los empates hacia afuera del cero.

En una de las [pruebas de METR](../test/functional/precision.test.ts), 1.271 acciones tienen un costo total de $301.104 y un valor de mercado de $291.694,50. El rendimiento exacto es −3,125 %. Aproximar el costo unitario antes de calcular el porcentaje puede cambiar el redondeo de −3,13 % a −3,12 %.

Los [errores de dominio](../src/domain.ts) identifican la regla incumplida. La [capa HTTP](../src/http.ts) decide el estado de la respuesta y el campo asociado. Esto permite evaluar una orden sin depender de Fastify ni de los códigos HTTP.

## Órdenes concurrentes

TypeORM administra las conexiones y las transacciones. El SQL parametrizado permite controlar en qué momento se adquiere el bloqueo y cuándo se lee el saldo. La [creación de una orden](../src/orders/place-order.ts) usa el mismo gestor de TypeORM durante toda la transacción.

1. La transacción usa `READ COMMITTED` y bloquea la fila del usuario con [`SELECT … FOR UPDATE`](https://www.postgresql.org/docs/current/explicit-locking.html#LOCKING-ROWS). Las órdenes de otras cuentas pueden continuar.
2. Si el cliente envió una clave de idempotencia, la API busca una respuesta previa antes de consultar precios o evaluar fondos.
3. Para una orden nueva, la API lee los movimientos **en una consulta posterior al bloqueo**. Si tuvo que esperar a otra orden, esa [segunda lectura](https://www.postgresql.org/docs/current/transaction-iso.html#XACT-READ-COMMITTED) ya incluye los cambios que la primera confirmó.
4. La API guarda la orden y confirma la transacción antes de responder. Un rechazo por recursos insuficientes queda registrado. Si falla una escritura, PostgreSQL revierte la operación completa.

La garantía depende de que todas las escrituras que afecten la disponibilidad bloqueen primero la misma fila de usuario. Las [pruebas de concurrencia](../test/functional/concurrency.test.ts) verifican esta secuencia con dos instancias de Fastify y conexiones independientes.

## Idempotencia

El bloqueo evita comprometer dos veces los mismos recursos. Si el saldo alcanza para dos compras, un reintento después de una desconexión aún podría duplicar la operación. Para distinguirlo de una nueva compra, la API admite [`Idempotency-Key`](contratos-api.md#reintentos-con-idempotency-key).

La tabla auxiliar [`api.order_requests`](../db/idempotency.sql) conserva la solicitud normalizada y la respuesta, con una clave primaria compuesta por usuario y clave de idempotencia. Las cuatro tablas de Cocos permanecen intactas. Guardar la solicitud permite distinguir dos montos que dan la misma cantidad de acciones y que serían indistinguibles en `orders`.

La [comparación en JSONB](../src/orders/idempotency.ts) ignora el orden de las propiedades. La API normaliza los importes antes de comparar y recupera la respuesta original aunque hayan cambiado la cotización o el saldo. La orden y su respuesta se guardan en la misma transacción.

Las claves no vencen automáticamente. El almacenamiento crece con cada clave nueva. Las [pruebas de idempotencia](../test/functional/idempotency.test.ts) cubren reintentos simultáneos, cambios de precio y fallos al guardar la respuesta.
