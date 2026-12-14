# Contratos HTTP de la API de Cocos

Los ejemplos parten de la [cuenta del usuario 1](portfolio-usuario-1.md) y son independientes. Para ejecutar una secuencia completa, usá la [colección de REST Client](../examples/cocos.http).

| Operación | Respuesta esperada |
|---|---|
| `GET /users/:userId/portfolio` | `200 OK` con el efectivo, el patrimonio y las posiciones |
| `GET /instruments?query=pamp` | `200 OK` con una lista de acciones |
| `POST /users/:userId/orders` | `201 Created` si se registró una orden, incluso si quedó `REJECTED` |

## Convenciones

- Cuerpos en `application/json`, propiedades en inglés y `camelCase`. Las rutas de cuenta toman el usuario exclusivamente del parámetro `userId`. Los identificadores son enteros positivos.
- Todos los precios e importes se expresan en ARS como cadenas decimales con punto y sin separadores de miles. Las entradas admiten de cero a dos decimales, por ejemplo `"1000"` y `"925.85"`. No se admiten números JSON para dinero, exponentes ni signos en importes de entrada. Las salidas llevan dos decimales.
- Los rendimientos y variaciones se expresan como porcentajes con dos decimales. `"0.44"` representa 0,44 %. Se redondea solo al presentar, al más cercano y, en empates, alejándose de cero. `null` identifica un dato que no se puede determinar.
- La API rechaza campos desconocidos, parámetros repetidos y valores de tipo incorrecto.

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

`quantity` indica la tenencia neta y `availableQuantity` las unidades que se pueden vender. Las posiciones con saldo cero se omiten. Cada `priceDate` corresponde al último cierre del instrumento. Las [reglas de negocio](decisiones-de-negocio.md) detallan el cálculo de saldos y rendimientos.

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

`query` es obligatorio y debe contener texto después de quitar los espacios de los extremos. La búsqueda compara el texto como subcadena literal de ticker o nombre, sin distinguir mayúsculas. El resultado contiene únicamente acciones, ordenadas por ticker e identificador.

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
| `quantity` | entero | De 1 a 2.147.483.647 unidades. |
| `amount` | cadena decimal | Monto positivo en pesos. |
| `price` | cadena decimal | Precio unitario positivo, hasta `"99999999.99"` según el esquema. Obligatorio para `LIMIT` y prohibido para `MARKET`. |

Enviá `quantity` o `amount`, nunca ambos. Si indicás un monto, la API calcula cuántas acciones enteras alcanza a cubrir al precio de la orden.

**Una orden confirmada en la base devuelve [201 Created](https://www.rfc-editor.org/rfc/rfc9110.html#section-15.3.2).** El cliente consulta `status` para conocer el resultado. La cabecera `Location` identifica la orden, por ejemplo `/users/1/orders/12`. El alcance no incluye una consulta individual de órdenes.

### Reintentos con Idempotency-Key

La cabecera opcional `Idempotency-Key` admite de 1 a 128 caracteres (`A-Z`, `a-z`, `0-9`, `.`, `_`, `:` y `-`). La clave distingue mayúsculas. Sin ella, cada solicitud válida genera una orden independiente.

| Solicitud | Resultado |
|---|---|
| Primera solicitud válida con esa clave para ese usuario | `201`, `Idempotency-Replayed: false` |
| Mismo usuario, clave e instrucciones | El mismo `201`, cuerpo y `Location` con `Idempotency-Replayed: true`, incluso si la primera orden fue rechazada |
| Mismo usuario y clave con instrucciones distintas | `409 IDEMPOTENCY_KEY_CONFLICT`. No se crea otra orden |
| Otro usuario con la misma clave | Se procesa de forma independiente |

La API considera equivalentes `"10000"` y `"10000.00"` e ignora el orden de los campos. Cambiar el monto o sustituirlo por la cantidad calculada genera un conflicto. Los reintentos simultáneos esperan la confirmación de la primera solicitud. Las claves no vencen y los errores anteriores a la confirmación no las consumen.

### Compra de mercado por monto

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

Respuesta `201 Created`. El monto original supera el disponible aunque la única acción calculada cueste menos.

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

`orderValue` equivale a `quantity × price` incluso si la orden se rechaza. En ese caso, los fondos y las tenencias se mantienen intactos. `rejectionReason` indica si faltan pesos (`INSUFFICIENT_FUNDS`) o acciones (`INSUFFICIENT_SHARES`) y vale `null` en las órdenes aceptadas.

## Respuestas de error

Los tres endpoints devuelven un código estable en `error.code`. El campo `error.field` identifica el parámetro afectado o vale `null` si el error es general.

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
| 409 | `INVALID_ACCOUNT_HISTORY` | Un [movimiento histórico inválido](decisiones-de-negocio.md#movimientos-históricos-inválidos) impide determinar el saldo o las tenencias. La solicitud no crea una orden. |
| 413 | `VALIDATION_ERROR` | El cuerpo supera el límite de tamaño |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | El cuerpo de la orden no se envió como JSON |
| 422 | `INSTRUMENT_NOT_TRADABLE` | El instrumento existe pero no es una acción, por ejemplo ARS |
| 422 | `MARKET_PRICE_UNAVAILABLE` | Falta un cierre válido para ejecutar una `MARKET` |
| 422 | `QUANTITY_OUT_OF_RANGE` | El monto da cero acciones o una cantidad que supera la capacidad de `orders.size` |
| 500 | `INTERNAL_ERROR` | Fallo interno del servidor. |

Ante una desconexión, repetí la solicitud con la clave original. Para enviar otra orden, usá una clave nueva.
