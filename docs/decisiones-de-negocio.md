# Decisiones de negocio del challenge de Cocos

La [consigna](https://github.com/cocoscap/cocos-challenge/blob/main/backend-challenge.md) pide consultar el portfolio, buscar instrumentos y enviar órdenes. Este documento recoge los criterios acordados para el ejercicio. El [portfolio del usuario 1](portfolio-usuario-1.md) muestra las cuentas con los datos originales.

## Decisiones acordadas

| Tema | Decisión | Motivo |
|---|---|---|
| Historial de BMA | Conservar las ejecuciones y mostrar −10 acciones con valor negativo. Rechazar nuevas ventas sin tenencia disponible. | La venta ya acreditó pesos. Omitir la posición sobrevaluaría el patrimonio en $15.028. |
| Recursos comprometidos | Cada compra `NEW` reserva pesos y cada venta `NEW` reserva acciones del instrumento. | Dos órdenes podrían comprometer los mismos recursos. |
| Compra por monto | Comparar el monto solicitado con los pesos disponibles. Si lo supera, registrar `REJECTED` aunque las unidades enteras cuesten menos. | La consigna exige rechazar un monto superior al disponible. El redondeo determina la cantidad y conserva el límite de fondos solicitado. |
| Rendimiento | Mostrar la variación diaria del instrumento y el rendimiento de la posición abierta con costo promedio ponderado. | La primera responde cuánto cambió el precio en el día. El segundo mide el resultado pendiente sobre las acciones que quedan. |
| Acciones sin cotización | Incluirlas en la búsqueda y admitir `LIMIT` con precio válido y recursos suficientes. Impedir `MARKET`. | El usuario fija el precio límite. Una ejecución inmediata requiere un cierre de referencia. |
| Cancelación | Mantener las tres operaciones solicitadas. No ofrecer cancelación ni simular el mercado. | La consigna restringe la cancelación a órdenes `NEW`, pero no la enumera entre las operaciones a entregar. |
| Rechazo por recursos insuficientes | Confirmar el registro `REJECTED` y devolver `201 Created` con el estado y el motivo. | El cliente necesita distinguir una orden registrada y rechazada de una solicitud que no llegó a crear una orden. Ver los [contratos HTTP](contratos-api.md). |

## Cómo se calculan saldos y reservas

Para cada usuario, solo las órdenes `FILLED` modifican el efectivo y la tenencia. Las transferencias de ARS suman o restan `size` pesos. Las compras restan y las ventas suman `size × price` al efectivo, usando el precio de ejecución histórico. Por instrumento, la tenencia es la cantidad comprada menos la vendida.

| Magnitud | Cálculo |
|---|---|
| Pesos disponibles | Efectivo − suma de cantidad × precio límite de las compras `NEW` |
| Acciones disponibles para vender | Máximo entre cero y la tenencia neta menos las ventas `NEW` del mismo instrumento |
| Valor de una posición | Tenencia neta con su signo × último cierre del instrumento |
| Patrimonio | Efectivo total + suma de los valores de las posiciones |

Una compra pendiente no da acciones para vender. Una venta pendiente tampoco adelanta fondos ni reduce el valor de la posición. Las órdenes `REJECTED` y `CANCELLED` no afectan saldos ni reservas. Si una orden pasa de `NEW` a `FILLED`, se cuenta una sola vez como ejecución.

Una `LIMIT` válida entra como `NEW` incluso si su precio permitiría operarla de inmediato. **Sin cancelación, vencimiento ni simulación, la reserva dura mientras la orden siga en `NEW`.** No se infieren cambios de estado por antigüedad o por cotización.

La misma disponibilidad rige para `MARKET` y `LIMIT`, incluso cuando llegan dos solicitudes simultáneas. Si los recursos alcanzan para una sola, la otra debe quedar registrada como `REJECTED`.

## Rendimientos

- **Variación diaria del instrumento** = `(close / previousclose − 1) × 100`. Ambos precios provienen del registro más reciente por fecha de ese instrumento. Para BBAR corresponde usar $1.047,17 como cierre previo informado, aunque el registro del día anterior cierre en $1.062,20.
- **Rendimiento de la posición abierta** = `(close / costo promedio − 1) × 100` para una tenencia positiva. Excluye resultados de ventas anteriores.

El promedio se actualiza en cada compra ejecutada, ponderando el costo anterior por las unidades que siguen abiertas. Una venta parcial mantiene el costo unitario. Al llegar a cero, se cierra la posición y una recompra empieza con un costo nuevo.

Por ejemplo, comprar 10 a $100 y 10 a $200 deja 20 a $150. Vender 15 deja 5 a $150. Comprar otras 5 a $250 deja 10 a **$200**. Promediar todas las compras históricas daría $170 y volvería a contar acciones ya vendidas.

## Criterios acordados para casos abiertos

### Posiciones negativas y compras posteriores

Para BMA se informa la variación diaria del precio. El costo promedio y el rendimiento de la posición abierta quedan **sin dato** mientras la tenencia sea negativa. Calcular un retorno sobre la venta excedente supondría tratarla como una venta en corto, operación que la consigna no contempla. Un dato ausente se distingue de un rendimiento del 0 %.

Se permiten compras con fondos suficientes. Partiendo de −10, comprar 6 deja −4. Comprar 10 cierra la posición. Comprar 15 deja 5 con costo unitario igual al precio de esa compra. Son escenarios independientes. En ningún caso se arrastra el costo de las primeras 20 acciones vendidas.

### Precios faltantes

Una `MARKET` requiere un cierre positivo. Si falta, la solicitud no puede cotizarse y se informa el motivo sin inventar precio ni cantidad. Se trata como solicitud no procesable antes de crear la orden. La obligación explícita de persistir un rechazo por recursos insuficientes se mantiene para toda orden ya cuantificable.

Si una `LIMIT` sin cotización llegara a ejecutarse y todavía faltara el precio de mercado, se conservan la cantidad, el costo conocido y el efectivo. El valor de esa posición y el patrimonio completo quedan sin determinar. Valuarla en cero distorsionaría el total. Si solo falta `previousclose` o es cero, la única métrica afectada es la variación diaria.

### Cantidad, monto y rechazo

Aceptar exactamente una cantidad entera positiva o un monto positivo, para compras y ventas. Dividir el monto por el último cierre para `MARKET` o por el precio indicado para `LIMIT` y redondear la cantidad hacia abajo. No se admiten fracciones. En ventas, el monto funciona como tope del importe a precio de referencia.

En una compra por monto, validar el **monto original** contra el disponible, tanto para `MARKET` como para `LIMIT`. En una compra por cantidad, validar cantidad × precio. En una venta, validar las unidades solicitadas o calculadas contra las acciones vendibles. Si faltan recursos, registrar `REJECTED` sin reducir la cantidad ni modificar saldos o reservas.

Con $950 disponibles y PAMP a $925,85, pedir una compra por $1.000 da una acción pero se rechaza porque $1.000 supera $950. Pedir una acción o una compra por $950 sí es válido. En ambos casos, solo se debitan o reservan $925,85 y quedan $24,15 disponibles.

Una vez aceptada la compra, el compromiso real es el importe de las unidades enteras. Por ejemplo, si hay $10.000 disponibles y se piden $10.000 a $925,85, se compran o reservan 10 acciones por $9.258,50. Los $741,50 restantes quedan libres.

Un monto que da cero acciones, una cantidad fraccionaria o una `LIMIT` sin precio positivo se consideran entradas inválidas. ARS representa el efectivo de la cuenta y queda fuera de la búsqueda de acciones y de las órdenes de compra o venta.

### Convenciones de cálculo

Reconstruir las ejecuciones en orden de `datetime` y desempatar por `id` porque el modelo no registra un instante de ejecución separado. Conservar la precisión del promedio durante los cálculos y redondear al presentar importes y porcentajes a dos decimales. Omitir las posiciones en cero. Un usuario existente sin movimientos tiene patrimonio y disponible en cero y ninguna posición.
