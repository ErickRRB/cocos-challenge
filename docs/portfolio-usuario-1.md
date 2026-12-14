# Portfolio de referencia del usuario 1

Cuenta 10001, importes en ARS. El ejemplo toma las 11 órdenes originales del [SQL de Cocos](https://github.com/cocoscap/cocos-challenge/blob/main/database.sql#L262-L273), cotejadas con Neon, y los cierres del 14/07/2023. Las [decisiones de negocio](decisiones-de-negocio.md) explican las reservas y las métricas. Los ejemplos posteriores parten siempre de esta misma cuenta sin modificaciones.

## Resultado esperado

| Concepto | Importe |
|---|---:|
| Aportes netos | $900.000,00 |
| Efectivo | $753.000,00 |
| Reservado en compras | $125.500,00 |
| **Pesos disponibles para operar** | **$627.500,00** |
| Valor neto de las posiciones | $136.756,00 |
| **Patrimonio total** | **$889.756,00** |
| Diferencia respecto de aportes netos | −$10.244,00 |

| Activo | Tenencia | Vendible | Cierre previo | Cierre | Valor | Variación diaria | Costo unitario | Rendimiento abierto |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| PAMP | 40 | 40 | $921,80 | $925,85 | $37.034 | +0,44 % | $930 | −0,45 % |
| METR | 500 | 500 | $232,00 | $229,50 | $114.750 | −1,08 % | $250 | −8,20 % |
| BMA | −10 | 0 | $1.520,25 | $1.502,80 | −$15.028 | −1,15 % | Sin dato | Sin dato |

La referencia contiene tres posiciones. LOMA solo tiene una orden pendiente y ARS ya está incluido en el efectivo. Para BMA, la ausencia de costo y rendimiento abierto sigue el criterio acordado para tenencias negativas. Su cantidad, su valor y la variación del instrumento se obtienen directamente de los datos.

## Reconstrucción del efectivo

| ID | Fecha | Movimiento | Estado | Impacto | Efectivo acumulado |
|---:|---|---|---|---:|---:|
| 1 | 12/07 | Depósito de $1.000.000 | FILLED | +$1.000.000 | $1.000.000 |
| 2 | 12/07 | Compra 50 PAMP a $930 | FILLED | −$46.500 | $953.500 |
| 3 | 12/07 | Compra 50 PAMP a $920 | CANCELLED | $0 | $953.500 |
| 4 | 12/07 | Venta 10 PAMP a $940 | FILLED | +$9.400 | $962.900 |
| 5 | 12/07 | Compra 50 LOMA a $710 | NEW | $0 | $962.900 |
| 6 | 12/07 | Venta 100 PAMP a $950 | REJECTED | $0 | $962.900 |
| 7 | 13/07 | Compra 60 BMA a $1.500 | NEW | $0 | $962.900 |
| 8 | 13/07 | Extracción de $100.000 | FILLED | −$100.000 | $862.900 |
| 9 | 13/07 | Compra 20 BMA a $1.540 | FILLED | −$30.800 | $832.100 |
| 10 | 13/07 | Compra 500 METR a $250 | FILLED | −$125.000 | $707.100 |
| 11 | 13/07 | Venta 30 BMA a $1.530 | FILLED | +$45.900 | $753.000 |

Las 7 ejecuciones dan $1.000.000 − $100.000 − $202.300 + $55.300 = **$753.000**. La orden 9 cuenta aunque sea de tipo `LIMIT`. La 11 acredita la venta completa y deja 20 − 30 = −10 BMA.

Las órdenes 5 y 7 reservan 50 × $710 + 60 × $1.500 = **$125.500**. El disponible es $753.000 − $125.500 = **$627.500**. Las órdenes 3 y 6 no reservan recursos.

## Dos comprobaciones independientes del patrimonio

Por valuación, $753.000 + $37.034 + $114.750 − $15.028 = **$889.756**. Si se omite BMA se obtienen $904.784. Si se resta la reserva del patrimonio se obtienen $764.256. Ambos valores indican un error.

Por movimientos, se suma para cada activo lo obtenido en ventas y su valor actual, y se resta lo gastado en compras.

| Activo | Ventas + valor actual − compras | Resultado |
|---|---|---:|
| PAMP | $9.400 + $37.034 − $46.500 | −$66 |
| METR | $0 + $114.750 − $125.000 | −$10.250 |
| BMA | $45.900 − $15.028 − $30.800 | +$72 |
| **Total** | | **−$10.244** |

Los $900.000 aportados menos $10.244 también dan **$889.756**. En PAMP, la venta realizó $100 de ganancia y las 40 acciones abiertas pierden $166. El rendimiento abierto usa −$166 sobre $37.200 de costo remanente. En BMA, el resultado monetario de +$72 se puede conciliar sin asignar un rendimiento porcentual a la tenencia negativa.

## Escenarios independientes para pruebas futuras

| Operación hipotética sobre la cuenta original | Resultado esperado |
|---|---|
| Compra `LIMIT` de 500 PAMP a $1.255 | `NEW`. Reserva exactamente $627.500 y deja $0 disponibles. El patrimonio sigue en $889.756. |
| Compra `LIMIT` de 500 PAMP a $1.255,01 | `REJECTED`. Excede el disponible en $5 aunque el efectivo total alcance. |
| Venta `LIMIT` de 30 PAMP y luego venta de 11 PAMP | La primera queda `NEW`. Se conservan 40 acciones, quedan 10 vendibles y la segunda se registra como `REJECTED`. |
| Venta de 1 BMA | `REJECTED`. Las 60 BMA pendientes no están disponibles. |
| Compra `MARKET` de 15 BMA | `FILLED` por $22.542. Quedan 5 BMA a $1.502,80, $604.958 disponibles y el mismo patrimonio al mismo cierre. |
| Compra `MARKET` de PAMP por $10.000 | `FILLED` por 10 acciones a $925,85. Quedan 50 PAMP con promedio de $929,17 y $618.241,50 disponibles. |
| Compra de 10 PGR sin cotización | Una `LIMIT` a $100 reserva $1.000. Una `MARKET` no se puede ejecutar. |

### Compra por monto con $950 disponibles

Desde la cuenta original, una compra `LIMIT` de 500 LOMA a $1.253,10 queda `NEW` y reserva $626.550. Quedan $950 disponibles, $753.000 de efectivo y $889.756 de patrimonio. Cada fila siguiente parte de ese mismo estado y usa PAMP a $925,85.

| Solicitud | Cantidad calculada o indicada | Resultado | Disponible final |
|---|---:|---|---:|
| Compra `MARKET` por $1.000 | 1 | `REJECTED` por monto solicitado | $950,00 |
| Compra `LIMIT` por $950,01 a $925,85 | 1 | `REJECTED` sin reserva adicional | $950,00 |
| Compra `LIMIT` por $950 a $925,85 | 1 | `NEW` con reserva de $925,85 | $24,15 |
| Compra `MARKET` de 1 acción | 1 | `FILLED` con débito de $925,85 | $24,15 |
