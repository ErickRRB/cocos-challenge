# Cocos Challenge

Base de la API con Node.js 22, TypeScript, Fastify, TypeORM y PostgreSQL 17. El servidor abre la conexión al iniciar y la cierra al recibir SIGINT o SIGTERM. Las tres operaciones de negocio están [documentadas](docs/contratos-api.md) y pendientes de implementación. Por ahora `GET /` devuelve `404`.

## Ejecutar con Docker Compose

Desde la raíz del repositorio, ejecutá estos comandos con Docker y Compose v2.

```sh
docker compose --env-file .env.example up --build -d
docker compose --env-file .env.example ps
```

La API escucha en `http://127.0.0.1:3000` y PostgreSQL en `127.0.0.1:5433`. El archivo `.env.example` solo define puertos. Los servicios usan la configuración de desarrollo de `compose.yaml` y no necesitan una cuenta de Neon. Las credenciales de Compose son exclusivamente locales.

La primera vez que se inicia un volumen vacío, PostgreSQL carga [db/database.sql](db/database.sql), copia del [SQL de referencia de Cocos](https://github.com/cocoscap/cocos-challenge/blob/main/database.sql). Este comando detiene la aplicación y conserva los datos.

```sh
docker compose --env-file .env.example down
```

## Desarrollar con Node.js

Usar Node.js 22.13 o posterior de la rama 22 y npm. Si la API ya corre en Docker, detenerla antes de usar el mismo puerto con Node.

```sh
npm ci
npm run compose -- up -d db
npm run dev
```

El servidor local se conecta de forma predeterminada a `cocos` en el puerto 5433. Se pueden definir `DATABASE_URL`, `HOST` y `PORT` en el entorno del proceso. Al cambiar el puerto publicado de PostgreSQL, ajustar también `DATABASE_URL`. El archivo privado `.env` queda fuera de Git y del contexto de construcción.

## Verificar el proyecto

| Comando           | Alcance                                                  |
| ----------------- | -------------------------------------------------------- |
| `npm run check`   | Tipos, ESLint, Prettier, pruebas unitarias y compilación |
| `npm test`        | Vitest sin una base de datos                             |
| `npm run test:db` | Pruebas de integración con PostgreSQL en Docker          |
| `npm run lint`    | ESLint con reglas de TypeScript                          |
| `npm run format`  | Aplicar Prettier                                         |
| `npm run build`   | Compilar a `dist/`                                       |
| `npm start`       | Ejecutar la compilación                                  |

La prueba unitaria verifica los esquemas JSON de Fastify mediante una ruta creada solo en el test. La de integración comprueba el arranque con TypeORM, la lectura de una cotización como texto, una operación con `decimal.js` y el cierre del pool.

El comando `npm run test:db` usa el proyecto de Compose `cocos-challenge-test`. Su base `cocos_test` carga el mismo SQL en memoria, sin publicar puertos ni compartir almacenamiento con desarrollo. Al terminar las pruebas, los contenedores se detienen y los datos efímeros se descartan.

## Documentación

- [Decisiones de negocio](docs/decisiones-de-negocio.md)
- [Portfolio de referencia y escenarios de prueba](docs/portfolio-usuario-1.md)
- [Estructura y decisiones técnicas](docs/estructura-propuesta.md)
- [Contratos HTTP](docs/contratos-api.md)
