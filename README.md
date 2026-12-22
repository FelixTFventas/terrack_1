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
npm run build
npm run db:local
npm run dev
```

## Funciones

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

React/TypeScript, APIs compatibles con Next.js mediante Vinext, Cloudflare Worker,
D1, Drizzle y R2. PWA con service worker e IndexedDB cifrado para trabajo en campo.

## Validar

```sh
npm run typecheck
npm test
npm run test:db
npm run build
npm run test:api
npm run test:browser
```

Las pruebas de integración crean una base y un almacén temporales y los descartan.
La prueba de navegador utiliza Chrome instalado y comprueba el flujo móvil y offline.

## Límites importantes

- **No está desplegada.** Antes de publicar hay que integrar una pasarela de
  autenticación verificada y configurar sus secretos. La producción falla cerrada
  si falta esa protección.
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
- Sin panel de superadministrador, suscripciones, ingresos, inventario de repuestos,
  depreciación, facturación electrónica ni contabilidad completa.
