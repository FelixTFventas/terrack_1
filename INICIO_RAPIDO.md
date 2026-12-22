# Terrack · Inicio rápido

## Requisitos

- Node.js 22.13 o posterior y npm.
- Python para las pruebas de base de datos.
- Chrome para la prueba de navegador (`npm run test:browser`).

## Primera instalación local (Windows, macOS o Linux)

Dentro de esta carpeta:

```sh
npm ci
npm run build
npm run db:local
npm run dev
```

Abre la dirección que indique la terminal (normalmente `http://localhost:5173`).
En desarrollo se utiliza una identidad local de prueba. No expongas este servidor
a internet ni lo utilices como servidor de producción.

`db:local` aplica las migraciones pendientes y registra cuáles ya ejecutó.
No repitas manualmente las migraciones iniciales de una instalación nueva.

### Si ya utilizabas la versión anterior

Haz primero una copia de tu base de datos y tus documentos. Si ejecutaste las dos
migraciones originales manualmente, **no ejecutes `db:local` sobre esa base**,
porque no existe su historial de migraciones. Después de construir, aplica solo:

```sh
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0002_companies_usage.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0003_dashing_fantastic_four.sql
```

Hazlo una sola vez. Los datos anteriores quedan en la empresa `legacy`. Los
usuarios conservan sus perfiles, pero un nombre escrito en la ficha de una máquina
ya no otorga acceso: el administrador debe asignar las cuentas explícitamente.

## Probar el flujo

1. Crea tu empresa con tu cuenta.
2. En **Maquinaria**, agrega un equipo y selecciona con o sin horómetro.
   Puedes elegir una **foto principal opcional** desde la galería o la cámara.
   Se muestra una vista previa; admite JPG, PNG y WEBP de hasta 10 MB.
3. En **Configuración → Equipo y permisos**, agrega el correo del operario.
4. Abre la ficha de la máquina y asígnalo en **Operarios autorizados**.
5. El operario entra con su cuenta y verá **Jornadas y uso**.
6. Antes de salir al campo, pulsa **Preparar / desbloquear sin conexión**.
7. Elige un PIN local de 6 a 12 dígitos y espera a que termine la descarga.
8. Sin internet puede registrar jornadas y fallas. Al recuperar conexión con la
   aplicación abierta, se enviarán; también existe **Sincronizar**.

El PIN cifra los datos locales; no reemplaza la cuenta de acceso. No es recuperable.
Las fotos se cargan y se consultan con conexión. Al editar la máquina puedes
cambiarlas o quitarlas; si no hay foto disponible se usa la ilustración del equipo.
En producción utiliza HTTPS e instala la aplicación desde el navegador. El
service worker no se activa en el servidor de desarrollo; para probar una recarga
totalmente sin conexión utiliza la compilación de producción o la prueba de navegador.

## Pruebas

```sh
npm run typecheck
npm test
npm run test:db
npm run build
npm run test:api
npm run test:browser
```

Las pruebas de API y navegador utilizan almacenamiento temporal independiente,
no la base de la empresa. La prueba de navegador genera capturas en `test-results/`.

## Antes de publicar

La compilación de producción **rechaza identidades sin una pasarela autenticada**.
Debes configurar el inicio de sesión, D1, R2 y `AUTH_GATEWAY_SECRET`, y hacer que la
pasarela inyecte ese secreto junto con la identidad verificada. No pongas el secreto
en JavaScript del navegador ni en el repositorio. Consulta `IMPLEMENTACION.md`.

No se ha publicado esta versión ni se han creado recursos en la nube.
