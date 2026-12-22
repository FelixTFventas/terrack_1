# Terrack · Superadmin exclusivo

## Estado y alcance

Implementación local para el UID autorizado por el propietario:
`5fdc59ea-68c6-4389-b69e-62d7510d836d`.
El UID no es una contraseña. Conocerlo no concede acceso.
**Crear una cuenta, modificar user_metadata o un perfil de empresa no crea superadmins.**

Esta actualización no ejecuta SQL contra Supabase, no modifica credenciales,
no envía correos reales, no sube cambios a GitHub ni despliega automáticamente.
Las pruebas usan un PostgreSQL temporal y simuladores de Auth/Storage.

El panel vive en **`/superadmin`**:

- Lista, búsqueda y filtros de empresas, contactos y contadores de usuarios/máquinas.
- Suspensión y reactivación sin borrar datos ni bloquear otras empresas del usuario.
- Papelera recuperable, con confirmación del nombre y motivo obligatorio.
- Restauración al estado anterior: una empresa previamente suspendida no se reactiva
  solo por pasar por la papelera.
- Recuperación al correo verificado de un usuario activo de la empresa.
- Auditoría de consultas de detalle, cambios y resultados de envío.

No hay acceso global a fotos, documentos, jornadas, gastos o pagos. El superadmin
es exclusivo: no puede crear empresas ni utilizar una membresía accidental para
entrar a la operación de un cliente. No hay impersonación ni sesión de soporte
con acceso a datos privados; ese mecanismo requiere un diseño posterior de
consentimiento, alcance y caducidad.

## Activación segura en la instalación existente

Antes de comenzar, respalda los datos y conserva el despliegue actual para rollback.
No repitas las migraciones iniciales ya aplicadas.

1. En Supabase **Authentication → Users**, verifica que el UID indicado corresponde
   a la cuenta exclusiva y que su correo está confirmado. No debe ser una cuenta
   de uso diario ni pertenecer a empresas.
2. En **SQL Editor**, con rol `postgres`, ejecuta una sola vez:
   `supabase/migrations/202612230001_platform.sql`.
3. En otra consulta ejecuta:
   `supabase/bootstrap-superadmin.sql`.
   El script rechaza UID inexistente/no confirmado, membresías/invitaciones de
   empresa y la existencia de otro superadmin activo. Repetirlo no reactiva una
   cuenta revocada ni crea auditorías duplicadas.
4. En **Authentication → URL Configuration**, conserva Site URL y los callbacks
   existentes. Agrega exactamente:
   - `https://terrack-1.vercel.app/auth/recovery`
   - Para pruebas locales: `http://127.0.0.1:5173/auth/recovery`
5. En Vercel verifica `NEXT_PUBLIC_SITE_URL=https://terrack-1.vercel.app`.
   Opcionalmente define `SITE_URL` de servidor con el mismo origen para que el
   destino del correo no dependa de una variable pública incorporada al build.
   No se usa el host enviado por el solicitante ni un redirect del formulario.
6. Sube los cambios y despliega **después de aplicar la migración**. El nuevo código
   requiere sus funciones SQL. No elimines la migración para intentar corregir un
   error; conserva los datos y revisa el mensaje.
7. En una ventana privada entra con la cuenta exclusiva. La página principal
   detecta el rol y lleva a `/superadmin`.

No necesitas `service_role` ni un secreto de administrador de Supabase en Vercel.
El acceso SQL utiliza el mecanismo de transacciones y claims verificadas existente.
Mantén `DATABASE_URL` como Secret. Revisa el alcance de las variables: no compartas
la base de producción con despliegues Preview de código no confiable. Usa la URL
oficial para el superadmin y servicios separados para pruebas públicas.

## Doble factor obligatorio

1. Pulsa **Configurar doble factor**.
2. Escanea el QR con una aplicación autenticadora (Google/Microsoft Authenticator,
   1Password u otra compatible con TOTP).
3. Introduce el código de seis dígitos para verificar y abrir la consola.
4. Conserva el acceso al autenticador y su respaldo seguro según tu política.
   Nunca compartas QR, clave TOTP, códigos ni capturas con esas credenciales.

El enrolamiento es por acción explícita. Solo se reemplazan factores TOTP sin
verificar abandonados por esa misma cuenta; nunca se elimina un factor verificado
desde el panel.

El servidor valida `getUser()` y `getClaims()`, la coincidencia del UID, el factor
TOTP vigente y AAL2. Solo usa la fecha de MFA contenida en las claims verificadas.
Las operaciones globales caducan a los **15 minutos** desde el último TOTP y requieren
un nuevo desafío, incluso si un JWT se refresca. La base vuelve a comprobar el rol,
la antigüedad MFA y el factor. No basta con ocultar un botón o enviar una cabecera.

## Recuperación de contraseñas

En el detalle de una empresa selecciona el miembro y **Recuperar acceso**. Introduce
el motivo y verifica fuera del panel que se trata de una solicitud legítima.
Solo se permite recuperar cuentas existentes, activas en esa empresa, con correo
confirmado. No se pueden recuperar otras cuentas de plataforma desde este panel.

El destinatario es el correo actual verificado de Supabase, no un email arbitrario
introducido por soporte. El superadmin no conoce la contraseña, no recibe el enlace
y no cambia permisos ni autenticadores. Un usuario con varias empresas cambia la
contraseña de su cuenta completa, no la de una empresa.

Para el correo estándar de Supabase se utiliza una solicitud sin PKCE en el
navegador del superadmin. El destinatario abre `/auth/recovery`; el SDK oficial
consume el enlace, verifica al usuario y guarda su sesión mediante cookies SSR.
Después puede elegir su contraseña. También se conserva `/auth/confirm` para
plantillas personalizadas con `token_hash` y `type=recovery`.

Configura SMTP propio y revisa sus restricciones antes de usarlo con clientes.
La aceptación por Supabase **no garantiza la entrega del correo**.
Si alguien también perdió su correo, no existe cambio automático de destinatario:
requiere un procedimiento externo de verificación de identidad/propiedad.

Protecciones del envío:

- ID de solicitud idempotente; un reintento no vuelve a enviar.
- Máximo un intento por minuto y tres por hora por destinatario.
- Máximo diez por hora por superadmin.
- Se confirma la reserva/auditoría antes de invocar el proveedor externo.
- El resultado queda como `sent` (aceptado) o `unconfirmed` (sin confirmar).
- Una caída después del envío puede dejar `reserved`: no se reenvía automáticamente
  porque la entrega es ambigua. Revisa SMTP, auditoría y límites antes de solicitar
  otro intento.
- Nunca se guardan enlaces, tokens, hashes de recuperación, claves TOTP o contraseñas
  en las tablas de plataforma ni en la auditoría.

## Suspensión, papelera y offline

Las tablas y políticas tenant originales no reciben una excepción global para el
superadmin. Los helpers RLS y las políticas de Storage exigen empresa activa y
excluyen la cuenta de plataforma. El estado vive en una tabla privada sin permisos
directos para clientes o el rol de aplicación.

Los cambios de estado usan versión esperada y bloqueo por empresa. Las peticiones
tenant autorizadas mantienen un bloqueo compartido hasta terminar; una suspensión
espera a que esas operaciones finalicen antes de confirmarse.

Cuando una empresa queda suspendida/en papelera, las APIs responden 423/410,
respectivamente. La interfaz descarta la vista online y bloquea las claves
desbloqueadas, pero **no elimina los pendientes cifrados**. Otras empresas de la
misma cuenta conservan su acceso.

Una suspensión no puede retirar archivos ya descargados ni revocar instantáneamente
una copia en un dispositivo sin internet. La autorización offline existente dura
siete días en el flujo normal. Al reconectar, la sincronización se bloquea sin
borrar pendientes. No prometas borrado remoto de dispositivos desconectados.

La papelera registra una conservación mínima de treinta días. **No hay purga
automática ni botón de borrado irreversible en esta versión.** Los registros,
objetos privados y cuentas compartidas permanecen para permitir restauración.
Una purga futura debe cubrir datos, Storage, respaldos y retenciones legales.

## Auditoría y recuperación de la cuenta exclusiva

La auditoría de plataforma es privada y de solo lectura para la aplicación;
los endpoints autorizados solo pueden agregar eventos a través de funciones
acotadas. El propietario de PostgreSQL sigue teniendo control de infraestructura:
para requisitos de inmutabilidad frente al propietario, exporta también la
auditoría a almacenamiento externo con retención.

Si se pierde el autenticador, no hay un bypass por correo, contraseña maestra,
metadatos ni endpoint oculto. El propietario verificado del proyecto debe recuperar
la cuenta/factor desde los controles de Supabase, con revisión de identidad y
registro del incidente. Si ya no queda ningún factor TOTP verificado, la consola
deja de autorizar incluso JWT AAL2 antiguos.

Para revocar el rol de emergencia, un propietario autorizado puede ejecutar en
SQL Editor (no en el cliente):

```sql
BEGIN;
UPDATE private.platform_admins SET active=false
WHERE user_id='5fdc59ea-68c6-4389-b69e-62d7510d836d';
INSERT INTO private.platform_audit(actor_id,actor_email,action,reason)
VALUES('5fdc59ea-68c6-4389-b69e-62d7510d836d','infraestructura',
 'platform_revoked','Revocación manual de emergencia por el propietario');
COMMIT;
```

No reactives el rol sin verificar el incidente y la identidad. Cambiar la
configuración del frontend no cambia los permisos guardados en PostgreSQL.

## Validación local

Comprobaciones completadas con la actualización:

| Suite | Resultado |
|---|---|
| Dominio, marca, SQL, origen y requisitos MFA | 48 pruebas |
| PostgreSQL operativo | 25 verificaciones |
| PostgreSQL de plataforma y autorización | 34 verificaciones |
| API operativa | 92 verificaciones |
| API de plataforma | 40 verificaciones |
| Chrome móvil / offline operativo | 39 verificaciones |
| Chrome de plataforma y recuperación | 20 verificaciones |

Total: **298 comprobaciones**, TypeScript correcto, build de producción correcto y
auditoría npm sin avisos. Esto no activa ni verifica la cuenta del proyecto remoto.

```sh
npm test
npm run typecheck
npm run test:db
npm run test:platform-db
npm run build:test
npm run test:api
npm run test:platform-api
npm run test:browser
npm run test:platform-browser
npm run build
```

Las pruebas API/navegador usan el mismo puerto local de simulación y deben ejecutarse
secuencialmente, no en paralelo. No usan `.env.local` como conexión de datos:
el fixture impone un PostgreSQL aislado y Auth/Storage ficticios. Los desafíos MFA
simulados validan la integración y la autorización, no sustituyen una prueba final
de enrolamiento y envío con Supabase real.
Después de `npm run build:test`, puedes ejecutar las cuatro suites API/navegador
en orden con `npm run test:integration`.
