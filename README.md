# Terrack

Control de maquinaria por empresa: jornadas de uso, operarios asignados,
mantenimiento, proveedores, gastos distribuidos, pagos y comprobantes privados.
Interfaz en español, moneda COP y zona horaria America/Bogota.

## Empezar

Consulta **[INICIO_RAPIDO.md](INICIO_RAPIDO.md)** para instalar y ejecutar.
La arquitectura, seguridad, migración y límites están en
**[IMPLEMENTACION.md](IMPLEMENTACION.md)**.

```sh
npm ci
# Configura .env.local siguiendo DESPLIEGUE_VERCEL_SUPABASE.md
npm run dev
```

## Funciones

- Consola exclusiva de superadmin con MFA, suspensión/reactivación, recuperación
  de acceso, auditoría y papelera recuperable. Activación: **[SUPERADMIN.md](SUPERADMIN.md)**.

- Empresas independientes, selección de empresa y perfiles por membresía.
- Asignación explícita de operarios a una o varias máquinas.
- Foto principal opcional por máquina: cámara o galería, vista previa, cambio y eliminación.
- Jornadas con horómetro o con horario/pausas y horas declaradas.
- Reportes de fallas que generan órdenes correctivas al sincronizar.
- Modo de campo con copia operativa y pendientes cifrados mediante PIN.
- Sincronización sin duplicar horas, detección de superposiciones y revisión.
- Historial de contadores y reemplazo preservando el acumulado.
- Facturas distribuidas entre máquinas, revisión, aprobación y pagos parciales.
- Documentos privados, mantenimiento recurrente y alertas internas.
- Reportes de uso y costos que distinguen horas medidas, declaradas y estimaciones.
- Auditoría, permisos y separación entre datos reales y demostración.

## Tecnología

Next.js App Router, React y TypeScript en Vercel. Supabase PostgreSQL, Auth y
Storage privado. PWA con service worker e IndexedDB cifrado para trabajo en campo.
Despliegue paso a paso: **[DESPLIEGUE_VERCEL_SUPABASE.md](DESPLIEGUE_VERCEL_SUPABASE.md)**.

## Validar

```sh
npm run typecheck
npm test
npm run test:db
npm run build
npm run build:test
npm run test:api
npm run test:browser
```

Las pruebas de integración crean un PostgreSQL temporal, usan un simulador local
de los contratos de Auth/Storage y no se conectan a tu proyecto de Supabase.
La prueba de navegador utiliza Chrome y comprueba el flujo móvil y offline.
En Linux, el PostgreSQL temporal requiere ejecutar las pruebas como usuario no root.

## Límites importantes

- **Antes de publicar una instalación o actualización**, aplica sus migraciones pendientes de `supabase/migrations/`,
  configura las variables y las URL de Auth antes de publicar. No se aceptan
  identidades enviadas en cabeceras ni existe una cuenta automática de desarrollo.
- Las fotos y comprobantes admiten hasta **4 MB** por archivo para respetar
  el límite de entrada de las funciones de Vercel.
- La base local D1 y sus archivos no se borran ni se importan automáticamente.
  La instalación nueva comienza vacía. Respaldar y mapear identidades anteriores
  es un paso separado si necesitas trasladar datos reales o pendientes antiguos.
- Sin internet se registran jornadas y fallas; no se administran pagos ni permisos.
- La primera descarga exige internet. La autorización local dura siete días.
  Una revocación no puede llegar instantáneamente a un dispositivo desconectado.
- La sincronización automática necesita la aplicación abierta. Los documentos y
  fotos no se adjuntan offline en esta versión.
- La información pendiente solo existe en el dispositivo hasta sincronizar o
  respaldar. No borres datos del navegador; el PIN no es recuperable.
- Las jornadas validadas no se sobrescriben; las revisiones conservan el original.
  Falta un flujo de ajustes retroactivos para registros ya validados.
- Alertas dentro de la aplicación; correo, WhatsApp y envíos desatendidos requieren
  proveedor y planificador adicionales.
- Sin suscripciones, ingresos, inventario de repuestos,
  depreciación, facturación electrónica ni contabilidad completa.
