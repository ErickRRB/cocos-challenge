# Estructura acordada para la API de Cocos

La API usa Node.js, TypeScript, Fastify, TypeORM y PostgreSQL. Los [contratos HTTP](contratos-api.md) detallan las solicitudes y respuestas.

## Tres operaciones, un cálculo de cuenta

Una sola aplicación organizada por funcionalidad cubre las tres operaciones de la [consigna](https://github.com/cocoscap/cocos-challenge/blob/main/backend-challenge.md). Portfolio y órdenes comparten el cálculo de disponibilidad sobre los movimientos de una cuenta.

```text
src/
  app.ts                         Construye Fastify y registra rutas y dependencias
  server.ts                      Lee configuración, conecta, escucha y cierra recursos
  http.ts                        Validaciones compartidas y errores
  account/
    account-state.ts             Efectivo, tenencias, reservas y costo promedio móvil
    money.ts                     Aritmética decimal y conversión a unidades enteras
  portfolio/
    routes.ts                    Contrato HTTP de consulta
    get-portfolio.ts             Obtiene movimientos y cierres, compone la respuesta
    valuation.ts                 Patrimonio y rendimientos
  instruments/
    routes.ts                    Contrato HTTP de búsqueda
    search-instruments.ts        Búsqueda por ticker o nombre
  orders/
    routes.ts                    Contrato HTTP de envío
    place-order.ts               Coordina la transacción y guarda el resultado
    evaluate-order.ts            Determina precio, cantidad, disponibilidad y estado
    idempotency.ts               Compara instrucciones y recupera la respuesta original
  db/
    data-source.ts               Conexión y configuración de TypeORM
    account-queries.ts           Usuario, bloqueo y movimientos por cuenta
    market-queries.ts            Instrumentos y últimos cierres
test/
  unit/                          Reglas de cuenta, valuación y órdenes
  integration/                   Conexión, datos originales y precisión decimal
  functional/                    Solicitudes, persistencia, concurrencia e idempotencia
  fixtures/                      Datos reproducibles del ejercicio
docs/
  decisiones-de-negocio.md
  portfolio-usuario-1.md
  estructura-propuesta.md
  contratos-api.md
compose.yaml                     Aplicación, PostgreSQL local y PostgreSQL de pruebas
db/                              Datos originales y esquema auxiliar de idempotencia
examples/cocos.http              Solicitudes para REST Client
```

Cada archivo de rutas contiene los [esquemas de Fastify](https://fastify.dev/docs/latest/Reference/Validation-and-Serialization/) y la adaptación entre HTTP y el caso de uso. Los casos de uso coordinan consultas y decisiones. Los cálculos reciben valores de TypeScript y se pueden probar sin servidor ni conexión.

## Decisiones técnicas

- **Persistencia.** Las cuatro tablas originales y sus columnas quedan intactas. TypeORM administra las conexiones y las transacciones con sincronización automática desactivada. Las consultas usan SQL parametrizado sobre su gestor y resultados tipados, sin duplicar los mapeos en entidades. El esquema auxiliar `api` guarda los reintentos. La consulta del portfolio usa `REPEATABLE READ` para ver movimientos y cierres en una misma instantánea.
- **Precisión.** Leer los `NUMERIC` como texto y usar `decimal.js` para los cálculos monetarios, incluido el costo promedio. Construir los decimales directamente desde cadenas y redondear al presentar el resultado. Por ejemplo, un costo total de $10 dividido entre 3 acciones no debe convertirse en tres costos de $3,33 antes de calcular rendimientos.
- **Validación.** Usar los esquemas de Fastify para parámetros, cuerpo, consulta y respuesta. Configurar el cuerpo para rechazar tipos incorrectos y campos fuera del contrato, evitando que se conviertan o eliminen silenciosamente. El caso de uso valida la cotización y los recursos dentro de la transacción.
- **Entorno local.** Docker Compose iniciará la API y su PostgreSQL de desarrollo. Las pruebas de integración y funcionales usarán un servicio PostgreSQL separado, con conexión y almacenamiento propios. Ambas bases locales partirán del mismo SQL de referencia. El entorno de pruebas debe poder restaurar sus datos sin tocar desarrollo ni Neon.

## Recorrido por operación

El identificador de usuario se toma de la ruta en las dos operaciones de cuenta.

| Ruta | Recorrido |
|---|---|
| `GET /users/:userId/portfolio` | Verificar que el usuario exista, reconstruir su cuenta y obtener en conjunto el último cierre de cada posición. Valuar con las cantidades firmadas y el efectivo total. |
| `GET /instruments?query=pamp` | Buscar acciones por coincidencia parcial de ticker o nombre, sin distinguir mayúsculas. Incluir instrumentos sin cotización. |
| `POST /users/:userId/orders` | Validar la solicitud, obtener bajo bloqueo el estado de la cuenta, evaluar la orden y guardar su estado. |

El cálculo de cuenta procesa los movimientos por fecha e identificador según las [reglas acordadas](decisiones-de-negocio.md). Para los datos del ejercicio es suficiente reconstruirlos en cada operación. Así evitamos mantener saldos duplicados. El costo crece con el historial de cada usuario, algo a medir si aumenta el volumen.

La valuación es independiente. Para comprar PAMP solo se necesita su precio y la disponibilidad de la cuenta. Una cotización faltante de otro instrumento no impide operar. Para una `LIMIT` basta con el precio indicado y la existencia del instrumento.

## Envío de una orden

1. Fastify valida la forma del pedido, incluida la exclusión entre cantidad y monto. El monto original se conserva durante toda la evaluación.
2. El caso de uso inicia una [transacción de TypeORM](https://typeorm.io/docs/transactions/) con aislamiento `READ COMMITTED`. Primero bloquea la fila del usuario con [FOR UPDATE](https://www.postgresql.org/docs/current/explicit-locking.html#LOCKING-ROWS). Después lee los movimientos en una consulta separada. Todas las operaciones usan el gestor de esa transacción.
3. Si hay clave de idempotencia, se busca el resultado previo bajo el bloqueo. Solo si corresponde una nueva orden se consulta el instrumento, se reconstruye la cuenta y se comprueba el precio. Una `MARKET` sin cierre válido no genera orden.
4. Se calcula la cantidad entera. Para comprar por monto se compara el importe original con el disponible. Si se aprueba, el débito o reserva es cantidad × precio. Para vender se comparan las unidades con las acciones vendibles.
5. Se persiste `NEW`, `FILLED` o `REJECTED` y se confirma la transacción antes de responder `201 Created`. La falta de recursos es un resultado de negocio. Lanzar una excepción dentro de la transacción después del rechazo desharía el registro exigido. Un fallo de persistencia sí debe revertir la operación.

Si llegan dos órdenes de la misma cuenta, la segunda espera el bloqueo y la [lectura posterior](https://www.postgresql.org/docs/current/transaction-iso.html#XACT-READ-COMMITTED) incorpora lo confirmado por la primera. Otras cuentas pueden continuar. La garantía requiere que todas las escrituras que alteren la disponibilidad de esa cuenta respeten el mismo bloqueo.

**Límite del esquema recibido.** La tabla `orders` almacena cantidad y precio. Una compra por $1.000 y otra por $950 pueden traducirse en una sola acción de $925,85. El monto solicitado y el motivo de rechazo solo se pueden recuperar si se guardó la respuesta con una clave de idempotencia.

## Cómo verificar la implementación

| Nivel | Comprobación |
|---|---|
| Unitario | Usar el [usuario 1](portfolio-usuario-1.md) como referencia. Cubrir promedio tras venta y recompra, BMA negativa, reservas de ambos lados y los límites de $950. |
| Integración | Comprobar precisión decimal, selección de cierres por fecha y dos órdenes concurrentes en conexiones independientes. Si solo hay recursos para una, debe quedar una aceptada y otra `REJECTED`. |
| Funcional | Con [Fastify inject](https://fastify.dev/docs/latest/Guides/Testing/) enviar una orden a la app, comprobar la respuesta, verificar el registro en PostgreSQL y volver a consultar el portfolio. Incluir un rechazo persistido y una solicitud inválida sin registro. |

La instancia compartida de Neon se mantiene en solo lectura. La configuración local y las credenciales quedan fuera del control de versiones.

## Idempotencia transaccional

La clave primaria de [api.order_requests](../db/idempotency.sql) combina usuario y clave. Después de obtener el bloqueo se compara el cuerpo normalizado como JSONB. Si coincide, se recupera la respuesta sin volver a consultar cotizaciones ni recursos. Una diferencia produce un conflicto. La primera solicitud registra orden y respuesta en la misma transacción. Un fallo en cualquiera de las dos escrituras revierte ambas.

La retención dura tanto como la base local. Para una operación real de largo plazo quedaría por definir una política de retención que considere el plazo de reintentos y el crecimiento del historial.
