# Reglas de negocio

## Saldo y disponibilidad

Solo las órdenes `FILLED` modifican el efectivo y las tenencias. Los depósitos y las extracciones suman o restan `size` pesos. Cada compra descuenta `size × price` y cada venta acredita ese importe al precio histórico de ejecución. ARS representa el efectivo y queda fuera del catálogo de acciones.

| Concepto | Cálculo |
|---|---|
| Tenencia neta | Acciones compradas menos acciones vendidas |
| Pesos disponibles | Efectivo menos la suma de cantidad × precio límite de las compras `NEW` |
| Acciones vendibles | Máximo entre cero y la tenencia neta menos las unidades reservadas en ventas `NEW` del mismo instrumento |
| Valor de una posición | Tenencia neta con su signo × último cierre |
| Patrimonio | Efectivo total + suma de los valores de las posiciones |

Las reservas evitan comprometer los mismos recursos en varias órdenes. Una compra pendiente inmoviliza pesos sin sumar acciones. Una venta pendiente reserva acciones sin adelantar efectivo. En ambos casos el patrimonio se mantiene. Las órdenes `REJECTED` y `CANCELLED` no afectan saldos ni reservas.

La [consigna](https://github.com/cocoscap/cocos-challenge/blob/main/backend-challenge.md) limita la cancelación a órdenes `NEW`, pero deja la cancelación y la simulación del mercado fuera de las tres operaciones solicitadas. Una `LIMIT` aceptada queda en `NEW` aunque su precio permita ejecutarla. La reserva dura mientras conserve ese estado.

## Órdenes por cantidad o monto

La cantidad debe ser entera y positiva. Cuando el usuario indica un monto, la API lo divide por el último cierre para una `MARKET` o por el precio indicado para una `LIMIT` y redondea hacia abajo. Si el monto no alcanza para una acción, la solicitud falla antes de crear la orden.

| Solicitud | Recurso que debe estar disponible |
|---|---|
| Compra por cantidad | Cantidad × precio |
| Compra por monto | Monto solicitado antes de redondear la cantidad |
| Venta por cantidad o monto | Acciones indicadas o calculadas, descontando las que ya están reservadas |

Con $950 disponibles y PAMP a $925,85, una compra por $1.000 supera el saldo. Pedir una acción o invertir $950 sí permite comprar una unidad. En ambos casos quedan $24,15 libres porque solo se debita o reserva el valor de las unidades enteras. El [ejemplo del usuario 1](portfolio-usuario-1.md#compra-por-monto-con-950-disponibles) reproduce ese límite.

Si faltan recursos, la API registra la orden completa como `REJECTED` y conserva los saldos. El [contrato de órdenes](contratos-api.md#3-enviar-una-orden) distingue ese resultado de una solicitud inválida.

## Rendimientos y costo promedio

| Métrica | Fórmula | Interpretación |
|---|---|---|
| Variación diaria | `(close / previousclose − 1) × 100` | Cambio del precio del instrumento respecto del cierre previo informado |
| Rendimiento de la posición abierta | `(close / costo promedio − 1) × 100` | Ganancia o pérdida porcentual de las acciones que el usuario conserva |

La variación diaria usa ambos precios del último registro de mercado, como indica la consigna. En BBAR, el 14/07/2023 figura un cierre previo de $1.047,17, aunque el registro del 13/07 informa un cierre de $1.062,20.

Cada compra actualiza el costo promedio ponderado según las unidades que siguen en cartera. Una venta parcial conserva el costo unitario. Al cerrar la posición, la siguiente compra inicia un cálculo nuevo.

Por ejemplo, tras comprar 10 acciones a $100 y 10 a $200, el costo promedio es $150. Si se venden 15 y se compran otras 5 a $250, el nuevo promedio es **$200** por acción. Promediar todas las compras históricas daría $170 porque incluiría las unidades ya vendidas.

## Tenencia negativa de BMA

El [historial del usuario 1](portfolio-usuario-1.md#reconstrucción-del-efectivo) registra una compra ejecutada de 20 BMA y una venta ejecutada de 30. La compra de otras 60 sigue pendiente. Como el efectivo ya incluye la venta completa, omitir las −10 acciones inflaría el patrimonio en $15.028.

La posición conserva su valor negativo y la variación diaria del instrumento. El costo promedio y el rendimiento abierto quedan en `null` porque el ejercicio no define cómo valuar el rendimiento de una venta en corto. El usuario tiene cero acciones vendibles.

Una compra de 10 BMA cerraría la posición. Si comprara 15, las 5 restantes tendrían como costo unitario el precio de esa compra.

## Movimientos históricos inválidos

El esquema permite valores nulos y tipos de movimiento desconocidos. Interpretar un ajuste como una venta podría acreditar fondos inexistentes. Omitir una compra sin precio también podría inflar el saldo.

Si un movimiento relevante tiene un tipo o estado desconocido, una cantidad inválida o carece de datos necesarios para calcular su efecto, la API devuelve `409 INVALID_ACCOUNT_HISTORY` al consultar el portfolio o enviar una nueva orden. La cuenta vuelve a operar cuando se corrige el historial. Las transferencias solo requieren la cantidad de pesos. Las órdenes canceladas y rechazadas no intervienen en el cálculo.

## Instrumentos sin cotización

PGR e IRCP aparecen en la búsqueda y admiten órdenes `LIMIT` porque el usuario fija el precio. Una `MARKET` requiere un cierre positivo para ejecutarse.

Si falta el cierre de una posición abierta, la API conserva la cantidad, el costo conocido y el efectivo. El valor de mercado de esa posición y el patrimonio total quedan en `null` porque asignarle valor cero distorsionaría el resultado. Si solo falta el cierre previo o es cero, queda sin calcular únicamente la variación diaria.
