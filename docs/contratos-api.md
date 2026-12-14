# Contratos HTTP de la API de Cocos

Los ejemplos usan los [datos del usuario 1](portfolio-usuario-1.md) y las [reglas de negocio acordadas](decisiones-de-negocio.md). Los identificadores de órdenes nuevas son ilustrativos. Cada ejemplo de este documento es independiente. La [colección de REST Client](../examples/cocos.http) permite probar el flujo completo en orden.

| Operación | Respuesta esperada |
|---|---|
| `GET /users/:userId/portfolio` | `200 OK` con el efectivo, el patrimonio y las posiciones |
| `GET /instruments?query=pamp` | `200 OK` con una lista de acciones |
| `POST /users/:userId/orders` | `201 Created` si se registró una orden, incluso si quedó `REJECTED` |

## Convenciones

- Cuerpos en `application/json`, propiedades en inglés y `camelCase`. Las rutas de cuenta toman el usuario exclusivamente del parámetro `userId`. Los identificadores son enteros positivos.
- Todos los precios e importes se expresan en ARS como cadenas decimales con punto y sin separadores de miles. Las entradas admiten de cero a dos decimales, por ejemplo `"1000"` y `"925.85"`. No se admiten números JSON para dinero, exponentes ni signos en importes de entrada. Las salidas llevan dos decimales.
- Los rendimientos y variaciones se expresan como porcentajes con dos decimales. `"0.44"` representa 0,44 %. Se redondea solo al presentar, al más cercano y, en empates, alejándose de cero. `null` identifica un dato que no se puede determinar.
- Fastify valida la forma de la solicitud. Se rechazan campos desconocidos, parámetros repetidos y tipos de cuerpo incorrectos. La validación de recursos usa los datos de la cuenta.

## 1. Consultar el portfolio

`GET /users/1/portfolio` devuelve `200 OK`.

```json
{
  "userId": 1,
  "currency": "ARS",
  "totalValue": "889756.00",
  "cash": {
    "balance": "753000.00",
    "reserved": "125500.00",
    "available": "627500.00"
  },
  "positions": [
    {
      "instrumentId": 31,
      "ticker": "BMA",
      "quantity": -10,
      "availableQuantity": 0,
      "averageCost": null,
      "lastPrice": "1502.80",
      "priceDate": "2023-07-14",
      "marketValue": "-15028.00",
      "dailyChangePct": "-1.15",
      "openReturnPct": null
    },
    {
      "instrumentId": 54,
      "ticker": "METR",
      "quantity": 500,
      "availableQuantity": 500,
      "averageCost": "250.00",
      "lastPrice": "229.50",
      "priceDate": "2023-07-14",
      "marketValue": "114750.00",
      "dailyChangePct": "-1.08",
      "openReturnPct": "-8.20"
    },
    {
      "instrumentId": 47,
      "ticker": "PAMP",
      "quantity": 40,
      "availableQuantity": 40,
      "averageCost": "930.00",
      "lastPrice": "925.85",
      "priceDate": "2023-07-14",
      "marketValue": "37034.00",
      "dailyChangePct": "0.44",
      "openReturnPct": "-0.45"
    }
  ]
}
```

El patrimonio suma `cash.balance` y los valores de mercado con su signo. Las reservas solo reducen la disponibilidad. `quantity` expresa la tenencia histórica y `availableQuantity` las acciones vendibles. Se omiten tenencias en cero y se ordena por ticker e identificador.

La variación diaria mide el cambio del precio del instrumento. El rendimiento abierto compara el último precio con el costo promedio de la posición positiva. La fecha corresponde al cierre de cada instrumento y puede diferir entre posiciones.

| Situación | Resultado |
|---|---|
| Usuario existente sin movimientos | `200`, importes en `"0.00"` y `positions: []` |
| Usuario inexistente | `404 USER_NOT_FOUND` |
| Falta el último cierre válido de una posición | `200` con `totalValue`, `lastPrice`, `priceDate`, `marketValue` y ambos porcentajes de esa posición en `null`. Se conservan los demás datos conocidos. |
| Solo falta el cierre previo o es cero | Solo `dailyChangePct` queda en `null` |

## 2. Buscar instrumentos

`GET /instruments?query=pamp` devuelve `200 OK`.

```json
[
  {
    "id": 47,
    "ticker": "PAMP",
    "name": "Pampa Holding S.A.",
    "lastPrice": "925.85",
    "priceDate": "2023-07-14"
  }
]
```

`query` es obligatorio y debe contener texto después de quitar los espacios de los extremos. La búsqueda compara el texto como subcadena literal de ticker o nombre, sin distinguir mayúsculas. El resultado contiene únicamente acciones, ordenadas por ticker e identificador. Para el catálogo del ejercicio se devuelven todas las coincidencias.

- `?query=phoenix` encuentra PGR por nombre, con `lastPrice` y `priceDate` en `null`. Su `id` permite enviar una `LIMIT`.
- Sin coincidencias, la respuesta es `200` con `[]`. Una consulta ausente o vacía devuelve `400 VALIDATION_ERROR`.
- El identificador de cada resultado se envía como `instrumentId`. El último precio es informativo. La orden `MARKET` toma el cierre vigente al procesarse.

## 3. Enviar una orden

`POST /users/1/orders` recibe una compra o venta. Las transferencias históricas de ARS no forman parte de esta operación.

| Campo | Tipo | Regla |
|---|---|---|
| `instrumentId` | entero | Obligatorio. Identifica una acción existente. |
| `side` | cadena | `BUY` o `SELL` |
| `type` | cadena | `MARKET` o `LIMIT` |
| `quantity` | entero | De 1 a 2.147.483.647 unidades. Excluyente con `amount`. |
| `amount` | cadena decimal | Monto positivo en pesos. Excluyente con `quantity`. |
| `price` | cadena decimal | Precio unitario positivo, hasta `"99999999.99"` según el esquema. Obligatorio para `LIMIT` y prohibido para `MARKET`. |

Se exige exactamente uno entre `quantity` y `amount`. En ambos lados, la cantidad por monto se redondea hacia abajo al dividir por el precio aplicable. Se valida que el resultado sea al menos una acción y que quepa en `orders.size`.

**Una orden confirmada en la base devuelve [201 Created](https://www.rfc-editor.org/rfc/rfc9110.html#section-15.3.2).** El cliente consulta `status` para conocer el resultado. La cabecera `Location` identifica la orden, por ejemplo `/users/1/orders/12`. El alcance no incluye una consulta individual de órdenes.

### Reintentos con Idempotency-Key

El cliente puede enviar la cabecera `Idempotency-Key: demo-pamp-001` para identificar una intención de compra o venta. Se aceptan de 1 a 128 caracteres ASCII entre letras, dígitos, punto, guion, guion bajo y dos puntos. La clave distingue mayúsculas. Sin cabecera, cada envío válido genera una orden independiente.

| Solicitud | Resultado |
|---|---|
| Primera solicitud válida con esa clave para ese usuario | `201`, `Idempotency-Replayed: false` |
| Mismo usuario, clave e instrucciones | El mismo `201`, cuerpo y `Location` con `Idempotency-Replayed: true`, incluso si la primera orden fue rechazada |
| Mismo usuario y clave con instrucciones distintas | `409 IDEMPOTENCY_KEY_CONFLICT`. No se crea otra orden |
| Otro usuario con la misma clave | Se procesa de forma independiente |

El orden de los campos y los ceros decimales no cambian la solicitud. Por ejemplo, `"10000"` y `"10000.00"` son equivalentes. Cambiar el monto o sustituirlo por la cantidad calculada sí cambia la intención. Si llega un reintento durante el primer envío, espera su resolución. La respuesta se conserva en PostgreSQL sin vencimiento automático y sobrevive a reinicios de la API. Los errores previos a la confirmación no consumen la clave.

### Compra de mercado por monto

Solicitud con la disponibilidad original del usuario 1.

```json
{
  "instrumentId": 47,
  "side": "BUY",
  "type": "MARKET",
  "amount": "10000.00"
}
```

Respuesta `201 Created`. Se debitan $9.258,50 y quedan $618.241,50 disponibles.

```json
{
  "id": 12,
  "userId": 1,
  "instrumentId": 47,
  "side": "BUY",
  "type": "MARKET",
  "status": "FILLED",
  "requestedAmount": "10000.00",
  "quantity": 10,
  "price": "925.85",
  "orderValue": "9258.50",
  "rejectionReason": null
}
```

### Venta límite por cantidad

Solicitud sobre las 40 PAMP originales.

```json
{
  "instrumentId": 47,
  "side": "SELL",
  "type": "LIMIT",
  "quantity": 30,
  "price": "950.00"
}
```

Respuesta `201 Created`. Se mantienen 40 acciones, quedan 10 vendibles y todavía no se acredita efectivo.

```json
{
  "id": 12,
  "userId": 1,
  "instrumentId": 47,
  "side": "SELL",
  "type": "LIMIT",
  "status": "NEW",
  "requestedAmount": null,
  "quantity": 30,
  "price": "950.00",
  "orderValue": "28500.00",
  "rejectionReason": null
}
```

### Rechazo con $950 disponibles

En este [escenario de prueba](portfolio-usuario-1.md#compra-por-monto-con-950-disponibles), una orden previa dejó $950 disponibles. La solicitud pide $1.000.

```json
{
  "instrumentId": 47,
  "side": "BUY",
  "type": "MARKET",
  "amount": "1000.00"
}
```

Respuesta `201 Created`. El monto original supera el disponible aunque la única acción calculada cueste menos. La venta de más acciones que las vendibles produciría el mismo estado con motivo `INSUFFICIENT_SHARES`.

```json
{
  "id": 13,
  "userId": 1,
  "instrumentId": 47,
  "side": "BUY",
  "type": "MARKET",
  "status": "REJECTED",
  "requestedAmount": "1000.00",
  "quantity": 1,
  "price": "925.85",
  "orderValue": "925.85",
  "rejectionReason": "INSUFFICIENT_FUNDS"
}
```

`quantity` corresponde a `orders.size`. `price` es el precio utilizado para evaluar la orden. `orderValue` siempre equivale a cantidad × precio, incluso cuando se rechaza. Solo `FILLED` modifica efectivo y tenencia. Solo `NEW` reserva recursos. Un rechazo deja los $950 intactos.

`requestedAmount` y `rejectionReason` se comunican en la respuesta de creación. Con clave, la respuesta queda en `api.order_requests` para reproducirla. La tabla original `orders` no incluye esos campos. Los motivos posibles son `INSUFFICIENT_FUNDS` y `INSUFFICIENT_SHARES`. Las órdenes aceptadas devuelven `null` como motivo.

## Respuestas de error

Se utiliza el mismo formato de error en los tres endpoints. El cliente puede decidir según `code`. El texto describe el problema y `field` indica el parámetro afectado, o `null` si no corresponde a uno en particular.

Ejemplo de `422 Unprocessable Content` para una `MARKET` de PGR.

```json
{
  "error": {
    "code": "MARKET_PRICE_UNAVAILABLE",
    "message": "PGR no tiene un cierre válido para ejecutar una orden de mercado.",
    "field": "instrumentId"
  }
}
```

| HTTP | Código | Cuándo se devuelve |
|---|---|---|
| 400 | `VALIDATION_ERROR` | JSON inválido, campo desconocido, tipos incorrectos, monto y cantidad juntos o ausentes, precio en `MARKET` o falta de precio en `LIMIT` |
| 404 | `USER_NOT_FOUND` | Usuario inexistente |
| 404 | `INSTRUMENT_NOT_FOUND` | Instrumento inexistente |
| 409 | `IDEMPOTENCY_KEY_CONFLICT` | El usuario ya registró otra solicitud con la misma clave |
| 413 | `VALIDATION_ERROR` | El cuerpo supera el límite de tamaño |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | El cuerpo de la orden no se envió como JSON |
| 422 | `INSTRUMENT_NOT_TRADABLE` | El instrumento existe pero no es una acción, por ejemplo ARS |
| 422 | `MARKET_PRICE_UNAVAILABLE` | Falta un cierre válido para ejecutar una `MARKET` |
| 422 | `QUANTITY_OUT_OF_RANGE` | El monto da cero acciones o una cantidad que supera la capacidad de `orders.size` |
| 500 | `INTERNAL_ERROR` | Fallo interno. No exponer consultas, credenciales ni detalles de PostgreSQL. |

Un error de validación o de procesamiento previo no genera un registro. Si falla la persistencia se revierte la transacción. Ante una desconexión o una respuesta incierta, repetir la solicitud con su clave original. Para una nueva intención se utiliza una clave nueva.
