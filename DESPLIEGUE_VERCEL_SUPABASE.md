# Terrack · Desplegar en Vercel con Supabase

> **Actualización de superadmin:** en instalaciones existentes aplica únicamente
> la nueva migración y el bootstrap indicados en **[SUPERADMIN.md](SUPERADMIN.md)**.
> En instalaciones nuevas, después de los dos SQL iniciales, aplica también
> `202612230001_platform.sql`. El bootstrap se ejecuta aparte, solo cuando exista
> la cuenta exclusiva con el UID autorizado y correo confirmado.

El código está adaptado; estos pasos todavía requieren tu cuenta. La aplicación
no ha creado tablas, usuarios, buckets ni despliegues en tu proyecto remoto.

## 1. Preparar la base nueva

En tu proyecto **terrack** (`https://dkrwxdombjotqvrheyqb.supabase.co`):

1. Abre **SQL Editor → New query**.
2. Copia y ejecuta completo `supabase/migrations/202612220001_terrack.sql`.
3. En otra consulta, ejecuta `supabase/migrations/202612220002_storage.sql`.
4. Comprueba que existen las tablas y el bucket **terrack-private**, marcado privado.

Estos archivos son para una **instalación nueva**, se ejecutan una sola vez y cada
uno usa una transacción. Si aparece un error, no continúes ni borres tablas:
revisa el mensaje y la consulta. No uses los SQL de `drizzle/`.
Como alternativa para desarrolladores, los mismos archivos se pueden aplicar con
Supabase CLI y su historial (`supabase link` y `supabase db push`).
No mezcles SQL Editor y CLI sin reconciliar primero ese historial.

RLS queda habilitado en todas las tablas. No actives permisos públicos para
solucionar un error de acceso. No se necesita cargar datos de ejemplo manualmente.

## 2. Obtener las variables (sin compartir secretos)

En **Connect**, copia la URL del proyecto y su **Publishable key**. Después
selecciona **Transaction pooler**, normalmente puerto **6543**, y copia su URI.
Sustituye la contraseña dentro de la URI y codifica sus caracteres especiales.
Usa el host exacto que muestra Supabase, no uno inventado a partir del project ID.
El pooler de transacciones es apropiado para funciones serverless; el cliente usa
`prepare:false` y todas las operaciones de cada petición van en una transacción.

Variables requeridas:

| Variable | Valor / uso |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://dkrwxdombjotqvrheyqb.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key, no `secret` ni `service_role` |
| `DATABASE_URL` | URI privada del Transaction pooler, usuario `postgres.<project-ref>` |
| `NEXT_PUBLIC_SITE_URL` | URL base final, por ejemplo `https://terrack.vercel.app` |

La publishable key es pública por diseño. **DATABASE_URL contiene una contraseña:
nunca la pongas en una variable NEXT_PUBLIC, GitHub, capturas ni este chat.**
El código de base de datos está marcado `server-only`. No necesitas service_role.
`NEXT_PUBLIC_SITE_URL` documenta la URL de la instalación; los formularios de Auth
generan enlaces desde el origen actual, que debe estar autorizado en Supabase.

## 3. Configurar el acceso en Supabase

En **Authentication → Providers / Sign In**, habilita **Email** y mantén activada
la confirmación del correo. Configura una longitud mínima de 12 caracteres.

En **Authentication → URL Configuration**:

- **Site URL:** la URL final de Vercel.
- **Redirect URLs:** añade exactamente:
  - `https://TU-DOMINIO/auth/callback`
  - `https://TU-DOMINIO/auth/callback?next=/login%3Fmode=update`
  - `https://TU-DOMINIO/auth/confirm`
- Para trabajar localmente, añade sus equivalentes con `http://127.0.0.1:5173`.
  Usa siempre el mismo host; no alternes localhost y 127.0.0.1 durante la confirmación.

El callback permite confirmar la cuenta y recuperar contraseña mediante PKCE.
El enlace debe abrirse en el navegador donde se solicitó. Si quieres enlaces que
funcionen entre dispositivos, usa estas plantillas en **Email Templates**:

- Confirm signup:
  `<a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email">Confirmar correo</a>`
- Reset password:
  `<a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery">Cambiar contraseña</a>`

La aplicación incluye ambos endpoints. Estas plantillas usan la Site URL: en
desarrollo configura una instalación de prueba separada o vuelve a la plantilla
predeterminada que respeta RedirectTo. No autorices dominios ajenos.

Configura **SMTP propio** antes de invitar usuarios reales. El servicio de correo
integrado tiene límites y restricciones de destinatarios; revisa el plan actual.
Crear un miembro en Terrack registra su invitación por correo en la empresa,
pero **no envía un email automáticamente**: comparte el enlace de la aplicación;
el operario crea y confirma su cuenta con ese mismo correo.

## 4. Prueba local opcional antes de publicar

1. Copia `.env.example` a `.env.local`.
2. Completa la clave pública y `DATABASE_URL` en tu equipo.
3. Ejecuta `npm ci`, `npm run dev` y abre `http://127.0.0.1:5173`.
4. Crea una cuenta, confirma el correo y crea la empresa.

El `.env.local` está excluido de Git. Las pruebas automáticas no necesitan ni leen
tu proyecto real: crean PostgreSQL temporal y un simulador local de Auth/Storage.

```sh
npm test
npm run typecheck
npm run test:db
npm run build
npm run build:test
npm run test:api
npm run test:browser
```

`build:test` genera `.next-test/` con configuración local ficticia: no utiliza ni
sobrescribe `.next/` y no es la compilación que se despliega.
Las pruebas API y navegador se ejecutan una después de otra (el simulador local
reserva el puerto 54321). Chrome debe estar instalado para la última.

## 5. Preparar GitHub y Vercel

1. Sube los cambios de esta migración a `FelixTFventas/terrack_1`.
2. En Vercel importa ese repositorio.
3. Selecciona **Next.js**, raíz del repositorio y **Node.js 22.x**.
4. Build: `npm run build`; install: `npm ci`. Deja Output Directory automático.
   No uses `dist`, Vinext ni comandos Wrangler.
5. Agrega las cuatro variables de la tabla anterior al entorno **Production**.
6. Ubica las funciones cerca de la región de tu proyecto Supabase.
7. Despliega. Si la URL definitiva cambia, actualiza Site URL, Redirect URLs y
   `NEXT_PUBLIC_SITE_URL`; después vuelve a desplegar.

Las variables `NEXT_PUBLIC_*` se incorporan durante la compilación: un cambio
requiere un nuevo despliegue. No des secretos de producción a ramas no confiables.
Para Preview usa otro proyecto Supabase de pruebas, o deja Preview sin variables
privadas hasta decidir cómo aislarlo. No apuntes pruebas destructivas a producción.

## 6. Verificación antes de usar datos reales

- Sin sesión, `/api/companies` devuelve 401 y no hay identidad local automática.
- Registro, confirmación, login, recuperación y cierre de sesión funcionan.
- Crea empresas A y B con cuentas distintas: no deben ver máquinas ni archivos ajenos.
- Invita por correo un operario, que cree y confirme su cuenta; asígnale una máquina.
- El operario solo ve sus máquinas asignadas y no accede a gastos ni pagos.
- Prueba una foto y un comprobante privados, cambio y retirada de foto.
- Prueba jornadas con horómetro, sin horómetro y una declaración para revisión.
- Con HTTPS y la compilación de producción, prepara modo de campo, desconecta,
  recarga, desbloquea y registra una jornada; al reconectar debe sincronizar una vez.
- Prueba un pago parcial y el rechazo de un pago por encima del saldo.
- Comprueba que el proyecto Supabase y el bucket siguen privados.

## Datos anteriores y límites

- No se han eliminado `.wrangler/`, documentos ni IndexedDB. PostgreSQL empieza
  vacío; trasladar datos de D1/R2 requiere una importación separada, con copia previa.
- El dominio y los IDs de Supabase son nuevos. Los pendientes antiguos no se
  vinculan automáticamente a nuevas cuentas: respáldalos antes del cambio y no
  borres el navegador o el PIN. No se deben atribuir registros por nombres.
- Límite de carga: **4 MB por foto o comprobante** (margen bajo 4.5 MB de Vercel).
- Storage y PostgreSQL no comparten transacción. Se limpia la nueva carga si falla
  SQL y la foto anterior se borra solo después del commit. Una caída del proceso
  o un error de limpieza puede dejar objetos huérfanos privados: no son registros
  duplicados; requieren una tarea de conciliación antes de eliminar archivos.
- La autorización sin conexión dura siete días y requiere preparar el dispositivo.
  El navegador debe mantener el almacenamiento; no es una copia de seguridad.
- Los planes gratis tienen límites, pausas y políticas comerciales que pueden
  cambiar. Revisa los planes de Vercel/Supabase y configura copias de seguridad
  para datos y objetos antes del uso comercial.
