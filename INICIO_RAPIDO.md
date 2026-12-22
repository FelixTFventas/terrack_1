# Terrack · Inicio rápido

## Requisitos

- Node.js 22.13 o posterior y npm.
- Un proyecto Supabase configurado según `DESPLIEGUE_VERCEL_SUPABASE.md`.
- Chrome para la prueba de navegador (`npm run test:browser`).

## Primera instalación local (Windows, macOS o Linux)

Dentro de esta carpeta:

```sh
npm ci
# Copia .env.example a .env.local y completa los valores.
npm run dev
```

Abre `http://127.0.0.1:5173`. Crea tu cuenta en **Iniciar sesión → Crear una cuenta**
y confirma el correo. Tanto desarrollo como producción utilizan Supabase Auth:
no hay un usuario ficticio ni acceso mediante cabeceras.

### Si ya utilizabas la versión anterior

No borres `.wrangler/` ni los datos del navegador. Respalda la base, los archivos
y los pendientes de los dispositivos antes del cambio de dominio o de cuenta.
Las migraciones nuevas crean una instalación vacía en PostgreSQL; no convierten
datos SQLite. Las cuentas de Supabase reciben IDs diferentes: un traslado de
datos y pendientes anteriores requiere mapear usuarios, membresías y empresas.
Los SQL de `drizzle/` son históricos: **no los ejecutes en Supabase**.

## Probar el flujo

1. Crea tu empresa con tu cuenta.
2. En **Maquinaria**, agrega un equipo y selecciona con o sin horómetro.
   Puedes elegir una **foto principal opcional** desde la galería o la cámara.
   Se muestra una vista previa; admite JPG, PNG y WEBP de hasta 4 MB.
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
npm run build:test
npm run test:api
npm run test:browser
```

Las pruebas de API y navegador utilizan almacenamiento temporal independiente,
no la base de la empresa. La prueba de navegador genera capturas en `test-results/`.

## Antes de publicar

Sigue **[DESPLIEGUE_VERCEL_SUPABASE.md](DESPLIEGUE_VERCEL_SUPABASE.md)**:
migraciones PostgreSQL, variables de Vercel, confirmación del correo, enlaces de
recuperación, permisos y revisión con dos empresas. No necesitas `service_role`
ni `AUTH_GATEWAY_SECRET`. `DATABASE_URL` es exclusivamente de servidor.

El despliegue no se realiza automáticamente desde estos comandos locales.
Para actualizar una instalación existente con el superadmin, sigue `SUPERADMIN.md`
sin repetir los SQL iniciales ni volver a crear la base.
