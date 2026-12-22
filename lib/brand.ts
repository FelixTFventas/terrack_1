export const APP_NAME = 'Terrack';
export const APP_SLUG = 'terrack';
export const APP_TITLE = `${APP_NAME} · Control de maquinaria`;
export const EXPORT_FILES = {
 expenses: `gastos-${APP_SLUG}.csv`,
 usage: `uso-y-costos-${APP_SLUG}.csv`,
 pending: `${APP_SLUG}-pendientes.json`,
} as const;
