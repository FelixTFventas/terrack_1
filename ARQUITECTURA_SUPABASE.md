# Terrack · Arquitectura Vercel y Supabase

## Actualización: plataforma

La consola `/superadmin` utiliza funciones SECURITY DEFINER acotadas, sin grants
directos sobre tablas de plataforma ni excepciones globales en RLS tenant.
`private.platform_admins` contiene la asignación explícita por UID; cada operación
comprueba MFA reciente verificado. La suspensión y la papelera bloquean RLS y
Storage, manteniendo datos y membresías. Véase **[SUPERADMIN.md](SUPERADMIN.md)**
para activación, límites, correo, recuperación de MFA y pruebas de esta actualización.
La tabla de validación al final corresponde a la migración Vercel/Supabase anterior.

## Runtime y acceso

Next.js App Router y Route Handlers Node.js reemplazan Vinext/Workers. `proxy.ts`
renueva cookies con `@supabase/ssr`; cada API verifica otra vez el usuario mediante
`auth.getUser()` y exige correo confirmado. Se ignoran las antiguas cabeceras
de identidad. No hay usuarios de prueba habilitados en el runtime.

`lib/database.ts` abre una transacción por petición, establece las claims de la
identidad verificada con `set_config(..., true)` y cambia con `SET LOCAL ROLE`
a `terrack_app` (NOLOGIN/NOBYPASSRLS). Las claims y el rol no sobreviven al commit,
incluso con el pooler de transacciones. El contexto se aísla con AsyncLocalStorage.
Una respuesta de error revierte la transacción; `database().batch()` usa savepoints
para que los conflictos de sincronización puedan revisarse sin abortar otros ítems.

El pool se conecta con la URI privada de postgres del pooler. No se expone al
navegador ni hay endpoint de SQL arbitrario. El rol de aplicación no se concede a
`authenticated`, `anon` ni `authenticator`. Los clientes no tienen permisos directos
sobre tablas de negocio; todo cambio pasa por los controles de la API.

## Autorización

- RLS en todas las tablas: limita el rol del servidor a la empresa de la sesión.
- Los helpers SECURITY DEFINER están en `private`, con search_path fijo y permisos
  revocados a PUBLIC. Resuelven membresías sin políticas recursivas.
- RLS es la barrera entre empresas. Los perfiles dentro de la empresa, las
  asignaciones y la ocultación de datos financieros se aplican además en la API.
  No se debe conceder el rol del servidor ni acceso SQL directo a usuarios finales.
- Las invitaciones solo se reclaman con correo confirmado; se usa el ID estable
  de la membresía para asignar máquinas.
- La creación de empresa permite al creador insertar sus espacios y su primer admin.
- `safeOrigin` protege cambios desde otros orígenes. Cierre de sesión usa POST.

## Integridad y concurrencia

Las migraciones de `supabase/migrations/` son PostgreSQL nuevo, no una ejecución
de las migraciones SQLite. Mantienen IDs de texto y fechas ISO para conservar los
contratos de la interfaz; importes en bigint se decodifican como números seguros.
`lib/postgres-sql.ts` adapta únicamente el subconjunto SQL fijo del servidor:
placeholders, INSERT OR IGNORE, alertas y MAX escalar.

Triggers y bloqueos por registro conservan estas protecciones:

- Asignaciones y jornadas deben pertenecer a una misma empresa.
- La versión de máquina se comprueba bajo bloqueo FOR UPDATE.
- Superposiciones se comprueban tanto al insertar como al aceptar una revisión.
- Jornadas aceptadas y el contenido original de revisiones no se sobrescriben.
- Pagos bloquean el gasto y comprueban saldo y aprobación dentro de la transacción.
- Líneas aprobadas son inmutables; se valida comprobante/excepción y ciclo del gasto.
- Completar mantenimiento genera una única siguiente intervención, con fechas
  America/Bogota y checklist reiniciado.
- Una foto principal debe pertenecer a su máquina, espacio y tipo de contenido.

## Archivos

Bucket privado `terrack-private`. Las cargas usan la sesión del usuario, nunca
service_role. Las políticas Storage revisan membresía, espacio y, para operarios,
asignación activa a la máquina. La descarga pasa también por la API y no se cachea.
Cada carga recibe una clave nueva; no hay política UPDATE sobre objetos.

Las compensaciones de carga se registran antes de escribir metadatos. La
eliminación de una foto anterior se ejecuta después de confirmar SQL. Un fallo de
limpieza queda registrado en servidor, sin revelar claves al cliente. Falta un
recolector programado de objetos huérfanos para cubrir caídas abruptas.

## Offline y datos históricos

Se mantienen el formato del outbox, UUID idempotente, PIN e identificadores
IndexedDB `terrafleet-fieldwork-v1`. El service worker v3 solo cachea el shell
público y estáticos: excluye APIs, Auth, login, documentos y peticiones RSC.
El shell `/` sigue siendo estático y nunca incorpora identidad ni datos privados.
Se preserva la autorización local de siete días y la sincronización con revisión.

La conservación del almacenamiento no migra identidades ni dominios. Supabase
crea nuevos UUID de usuario: mover una base anterior o pendientes existentes
requiere respaldar y mapear las identidades de forma explícita. No hay importación
automática ni se ha modificado el almacenamiento D1/R2 local.

## Validación

Pruebas de dominio y SQL, PostgreSQL real temporal, endpoints reales de Next.js y
navegador móvil/offline. Auth y Storage se simulan solo en el proceso de pruebas;
el runtime productivo no contiene un acceso de prueba. Estas pruebas no sustituyen
la verificación final en un proyecto Supabase de staging.

Validación local de esta migración (22/12/2026):

| Verificación | Resultado |
|---|---|
| Dominio, fotos, marca, SQL y origen | 46 pruebas |
| PostgreSQL, RLS, triggers y concurrencia | 25 verificaciones |
| APIs de Next.js con PostgreSQL temporal | 92 verificaciones |
| Chrome móvil, Auth, fotos y offline | 39 verificaciones |
| TypeScript y build de producción | Correctos |
| Auditoría npm (incluidas dependencias de desarrollo) | 0 avisos |

No se ha desplegado ni conectado esta versión al proyecto remoto. Los datos
reales y las claves privadas no se han utilizado en estas pruebas.
