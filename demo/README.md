# Demo de portfolio

[Probar en Cloudflare](https://cocos-challenge-demo.eriickramiirez.workers.dev/)

La demo usa las mismas funciones de [reconstrucción de la cuenta](../src/account/account-state.ts), [valuación](../src/portfolio/valuation.ts) y [evaluación de órdenes](../src/orders/evaluate-order.ts) que la API local. El Worker reemplaza el transporte HTTP de Fastify y la persistencia de PostgreSQL para que cada visitante pueda operar sin compartir saldos.

Al compilar, [seed.ts](seed.ts) extrae las 65 acciones, las últimas cotizaciones y los 11 movimientos del usuario 1 del [SQL de referencia](../db/database.sql). El Worker no recibe credenciales ni se conecta a la base original.

## Aislamiento

La pestaña conserva un identificador aleatorio en `sessionStorage`. El [Worker](worker/index.ts) usa ese identificador para dirigir las operaciones a un Durable Object con su propia base SQLite. Cada orden nueva se evalúa y guarda sin intercalar otras operaciones. Un reintento con la misma clave e instrucciones recupera el resultado guardado.

Recargar conserva la sesión. **Reiniciar demo** genera otra clave de sesión y vuelve al estado inicial. El límite es de 100 órdenes nuevas por sesión, incluidos los rechazos. Una alarma borra las órdenes 24 horas después de la última orden registrada.

## Desarrollo y pruebas

Usá Node.js 22.23 o posterior de la rama 22. Instalá las dependencias de ambos proyectos desde la raíz del repositorio.

```sh
npm ci
cd demo
npm ci
npm run check
npm run dev
```

Con el servidor en `http://localhost:5173`, ejecutá las pruebas desde otra terminal en `demo/`.

```sh
npx playwright install chromium
npm test
```

Para usar Edge instalado, definí `PW_CHANNEL=msedge`. La variable `DEMO_URL` permite apuntar las pruebas a una instancia publicada. Los [escenarios de Playwright](tests/demo.spec.ts) verifican el aislamiento, los reintentos, la recuperación tras recargar y la estabilidad de la interfaz con respuestas demoradas.
