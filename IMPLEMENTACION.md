# Terrack · Implementación multiempresa y trabajo en campo

## Arquitectura

> **Actualización Vercel/Supabase:** la aplicación activa ahora utiliza Next.js
> estándar, Supabase Auth, PostgreSQL y Storage. Consulta
> [ARQUITECTURA_SUPABASE.md](ARQUITECTURA_SUPABASE.md) y
> [DESPLIEGUE_VERCEL_SUPABASE.md](DESPLIEGUE_VERCEL_SUPABASE.md).
> El resto de este documento describe la versión histórica de Cloudflare:
> sus bindings, pasarela de identidad y comandos ya no son la configuración activa.
> No ejecutes sus migraciones SQLite contra Supabase.

Se conserva React/TypeScript con Vinext, Cloudflare Worker, D1 y R2. La migración
`0002_companies_usage.sql` amplía la instalación sin modificar las migraciones anteriores.
Se actualizaron Next.js a 16.5.1, Zod a 4.6.7 y dependencias transitivas con avisos
de seguridad; el lockfile incluye las versiones probadas.

### Identidad Terrack

El nombre, título y archivos de exportación se centralizan en `lib/brand.ts`.
La marca, favicon y aplicación instalada utilizan Terrack, con el símbolo T/oruga
y los colores amarillo y oscuro. El paquete npm se llama `terrack`.

Este cambio no crea otra aplicación ni exige una migración de los datos. Se
conservan el identificador y la URL inicial de la PWA, las bases, buckets, usuarios,
claves de selección de empresa y la base IndexedDB cifrada original. Algunos
identificadores internos conservan el prefijo histórico `terrafleet` para no perder
pendientes ni romper la pasarela de autenticación existente; no son la marca visible.
El identificador de la cuenta local (`local-preview`) tampoco cambia.

El service worker sustituye únicamente las cachés públicas de la interfaz por
`terrack-shell-v2`; no elimina IndexedDB ni otras cachés del navegador. Para
actualizar una instalación existente, cierra sus pestañas y vuelve a abrirla con
conexión. No borres los datos del navegador.

- `companies`: empresas independientes.
- `members.company_id`: perfil por empresa; un correo puede pertenecer a varias.
- `company_spaces`: relaciona cada espacio operativo con su empresa. Los nuevos
  identificadores internos son `<company-id>:live` y `<company-id>:demo`.
  Los valores `live` y `demo` anteriores quedan relacionados con `legacy`.
- `machine_assignments`: asignaciones por identificador de membresía, con fecha
  de asignación y revocación. No se comparan nombres para autorizar.
- `usage_logs`: jornadas y fallas, identificadas por UUID generado en el dispositivo.
  Conservan datos originales, hora de recepción, origen y revisión.
- `machines.revision` y `write_guards`: comprobación transaccional de versiones.
  Una lectura obsoleta aborta el lote completo, en lugar de sobrescribir el contador.

Se preservan los módulos de proveedores, gastos, pagos, documentos, mantenimiento
y auditoría. Sus consultas se resuelven con el espacio de la empresa autorizada;
no se acepta un identificador de espacio arbitrario proporcionado por el cliente.

## Acceso

La pantalla de entrada permite crear y seleccionar empresas. Crear una empresa
concede administración **solo sobre esa nueva empresa**, no sobre toda la plataforma.
Una invitación consiste en registrar el correo autenticado en Equipo y permisos.
Si el proveedor restringe el acceso al sitio, también hay que autorizar allí al invitado.

Se mantienen cuatro perfiles existentes: administrador, administración, mantenimiento
y operario. El operario solo ve las máquinas asignadas y sus registros; no recibe
gastos, proveedores, directorio de usuarios ni comprobantes financieros.
Administración y permisos necesitan conexión.

### Producción: frontera de confianza

La autenticación original dependía de cabeceras `oai-authenticated-user-*`. No es
seguro exponer un Worker que acepte esas cabeceras directamente de internet.

Esta implementación falla de forma cerrada:

1. La pasarela debe autenticar realmente al usuario y verificar su correo.
2. Debe eliminar **todas** las cabeceras de identidad y de secreto enviadas por el visitante.
3. Inyecta `oai-authenticated-user-id`, `oai-authenticated-user-email` y, opcionalmente,
   el nombre codificado según el contrato de `app/chatgpt-auth.ts`.
4. Inyecta `x-terrafleet-gateway-secret`, cuyo valor debe coincidir con el secreto
   `AUTH_GATEWAY_SECRET` del Worker (mínimo 32 caracteres aleatorios).
5. El secreto se configura en ambos extremos mediante sus almacenes de secretos,
   nunca en el frontend, archivos públicos, parámetros de URL o código versionado.
6. Preferiblemente bloquea el acceso directo al origen. La pasarela también debe
   resolver las rutas de entrada y salida de sesión.

La ausencia de configuración produce HTTP 503; un secreto incorrecto produce 401.
Esto es un contrato de integración, **no un proveedor de autenticación implementado
ni un despliegue ya configurado**. Si se cambia de proveedor, debe adaptarse y
probarse esta frontera. Las pruebas usan un secreto exclusivamente temporal.

No se incorporó un panel de superadministrador, facturación de suscripciones ni
aprovisionamiento automático de infraestructura.

## Registro de uso

### Equipo con horómetro

Se requieren horario de inicio y final, lecturas inicial/final y segmento del contador.
El uso es la diferencia de lecturas, no la duración de la jornada. La diferencia no
puede superar razonablemente su duración. Los cambios de contador conservan
el acumulado mediante los desplazamientos existentes.

Una lectura incompatible, un cambio de modalidad o un contador reemplazado
mientras el dispositivo estaba desconectado dejan el registro en revisión.

### Equipo sin horómetro

Se calculan las horas a partir del horario menos las pausas. Se admite declarar
directamente las horas con una justificación; esos registros necesitan revisión.
Los registros validados se suman al acumulado una sola vez y alimentan los
vencimientos de mantenimiento.

Los horarios usan Colombia y admiten jornadas nocturnas de hasta 24 horas.
Los registros sin horario bloquean otra jornada del mismo equipo y fecha; los
registros con horario se comprueban por superposición, incluso entre operarios.

### Revisión

Los estados son `accepted`, `review` y `rejected`. Solo los validados modifican
contadores o generan órdenes de reparación. El administrador puede aceptar o
rechazar una revisión con justificación. No puede aceptar jornadas superpuestas
ni lecturas de otro segmento. Debe rechazar esas entradas y solicitar una correcta.

Los registros ya validados son inmutables. No hay todavía un editor para corregir
retroactivamente una jornada validada con sus ajustes contables/operativos.

Una falla de prioridad alta crea una orden correctiva y marca la máquina fuera
de servicio **cuando llega al servidor y se valida**. Sin internet solo es un reporte
local: no avisa a otros dispositivos ni sustituye los procedimientos de seguridad.

## Sin conexión

- El service worker conserva solo la interfaz y recursos estáticos del mismo origen.
  No almacena APIs, identidades, documentos ni rutas de autenticación.
- IndexedDB guarda una copia operativa y una cola de salida cifradas con AES-GCM;
  la clave se deriva del PIN mediante PBKDF2. Las claves permanecen en memoria.
- Cada copia se separa por cuenta, empresa y espacio. No contiene gastos,
  documentos, proveedores, auditoría ni directorio de usuarios.
- Se requiere primer acceso con internet, preparación del dispositivo y, en
  producción, HTTPS. El PIN se solicita nuevamente al abrir una sesión de navegador.
- La autorización local propuesta es de siete días desde la última descarga
  autenticada. No es una revocación remota instantánea ni un reloj inviolable.
  Un dispositivo desconectado no puede conocer inmediatamente un cambio de permisos.
- Cada envío se vuelve a autorizar en el servidor. Una asignación retirada deja
  los registros del operario anterior para revisión; una cuenta desactivada no
  puede sincronizar hasta resolver su acceso. Sus pendientes permanecen cifrados.
- La cola se guarda **antes** de anunciar éxito local. Los reintentos conservan
  el mismo UUID y contenido. Recibir el mismo registro dos veces no suma dos veces.
- Cada registro tiene una transacción independiente. Una entrada inválida no
  bloquea el resto del lote.
- El envío se intenta al volver la conexión, cada 30 segundos con la aplicación
  abierta y mediante el botón manual. No se promete ejecución con la aplicación cerrada.
- Se puede respaldar y restaurar la cola en JSON, validando cuenta, empresa y
  espacio. Esa exportación **no está cifrada** y debe custodiarse.
- No se cargan fotos ni documentos sin internet en esta primera versión.

El PIN no protege frente a un dispositivo comprometido o un ataque de fuerza bruta
fuera del navegador. Usa bloqueo del teléfono y no compartas el PIN. El navegador
puede perder su almacenamiento por limpieza, falta de espacio o desinstalación:
sin sincronización o respaldo, perder el dispositivo implica perder sus pendientes.

## Reportes y mantenimiento

`usage_daily` es un agregado consultado en el servidor de todas las jornadas validadas;
no depende del límite de 1.000 entradas de la vista de historial.
Los reportes distinguen jornadas medidas, declaradas, mixtas y estimaciones entre
lecturas. No afirman que un período esté completamente registrado por tener alguna jornada.

Se corrige la comparación de cumplimiento a la fecha de Colombia y la selección
de la lectura más alta cuando hay varias en la misma fecha. Las fechas personalizadas
vacías no provocan un error del panel.

## Mantenimiento del código

### Foto principal de la máquina

La migración `0003_dashing_fantastic_four.sql` añade `machine_photos`, sin modificar
los registros existentes. Sus triggers impiden asociar un documento o un archivo
de otra máquina/espacio como foto principal.

El formulario de alta y edición incluye cámara, galería, vista previa y opción de
quitar la imagen. Admite JPG, PNG y WEBP de hasta 10 MB y 40 megapíxeles. Se comprueba
la cabecera y las dimensiones en el servidor, sin confiar en el MIME del cliente.
Los archivos se conservan en R2 privado y se consultan mediante la API autenticada.

Solo administración de la empresa (perfil `admin`) y mantenimiento pueden cambiar
la foto. Los operarios asignados pueden verla. La imagen aparece en las tarjetas,
la ficha del equipo y la pantalla de campo; no se mezcla con sus documentos.
No se cachean sus bytes para uso offline: se muestra la ilustración si no puede
cargarse y se reintenta al recuperar conexión.

La carga usa un UUID y comprobación de la foto anterior para evitar duplicados y
sobrescrituras concurrentes. La sustitución cambia la referencia de forma
transaccional y elimina los metadatos anteriores; después elimina el objeto de R2.
Un fallo de esa limpieza se registra y puede dejar un objeto privado huérfano,
pero no una URL accesible mediante la API.

Si falla la carga después de guardar una máquina nueva, el formulario conserva
su identificador para reintentar sin duplicarla. La API está en
`/api/machines/:id/photo`; el selector y la visualización se implementan en
`components/machine-photo.tsx`.

- Cambios principales: `lib/server.ts`, `lib/usage-*.ts`, `lib/offline.ts`,
  `components/company-gate.tsx`, `components/fieldwork.tsx`,
  `components/machine-assignments.tsx`, `components/usage-reports.tsx`.
- API de empresas: `/api/companies`.
- Sincronización: `/api/sync`.
- Revisión: `/api/usage/review`.
- Se mantiene el esquema declarativo y el snapshot de Drizzle. Los triggers y
  migraciones de datos son SQL explícito: deben revisarse al generar futuras migraciones.
- No borres los datos locales de un operario para resolver un error de sincronización.
  Primero respalda los pendientes y diagnostica su estado.
