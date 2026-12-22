import { sql } from 'drizzle-orm';
import { sqliteTable, text, integer, real, uniqueIndex, index, check } from 'drizzle-orm/sqlite-core';
export const companies = sqliteTable('companies', {
 id:text().primaryKey(),name:text().notNull(),created_by:text().notNull(),created_at:text().notNull(),
});
export const companySpaces = sqliteTable('company_spaces', {
 id:text().primaryKey(),company_id:text().notNull().references(()=>companies.id),mode:text().notNull(),
},t=>[uniqueIndex('company_space_mode').on(t.company_id,t.mode),check('space_mode',sql`${t.mode} IN ('live','demo')`)]);
export const settings = sqliteTable('settings', { workspace: text().primaryKey(), value: text().notNull() });
export const members = sqliteTable('members', { id: text().primaryKey(), user_id: text(), email: text().notNull(), name: text().notNull(), role: text().notNull(), active: integer().notNull().default(1), company_id:text().notNull().default('legacy').references(()=>companies.id) }, t => [uniqueIndex('member_company_email').on(t.company_id,t.email),uniqueIndex('member_company_user').on(t.company_id,t.user_id).where(sql`${t.user_id} IS NOT NULL`)]);
export const machines = sqliteTable('machines', {
  id: text().primaryKey(), workspace: text().notNull(), code: text().notNull(), name: text().notNull(), type: text().notNull(), brand: text().notNull(), model: text().notNull(), serial: text().notNull().default(''), year: integer().notNull(), status: text().notNull(), location: text().notNull().default(''), operator: text().notNull().default(''), usage_mode:text().notNull().default('meter'),revision:integer().notNull().default(0), hours: real().notNull().default(0), km: real().notNull().default(0), hours_offset: real().notNull().default(0), km_offset: real().notNull().default(0), hours_segment: integer().notNull().default(0), km_segment: integer().notNull().default(0), last_reading: text(), last_km_reading: text(), notes: text().notNull().default(''), created_at: text().notNull()
}, t => [uniqueIndex('machine_code').on(t.workspace,t.code)]);
export const suppliers = sqliteTable('suppliers', { id:text().primaryKey(), workspace:text().notNull(), name:text().notNull(), tax_id:text().notNull().default(''), contact:text().notNull().default(''), phone:text().notNull().default(''), email:text().notNull().default(''), address:text().notNull().default(''), services:text().notNull().default(''), notes:text().notNull().default(''), active:integer().notNull().default(1), created_at:text().notNull() });
export const plans = sqliteTable('plans', { id:text().primaryKey(), workspace:text().notNull(), machine_id:text().notNull().references(()=>machines.id), title:text().notNull(), interval_days:integer(), interval_hours:real(), interval_km:real(), active:integer().notNull().default(1) });
export const maintenance = sqliteTable('maintenance', { id:text().primaryKey(), workspace:text().notNull(), machine_id:text().notNull().references(()=>machines.id), plan_id:text().references(()=>plans.id), supplier_id:text().references(()=>suppliers.id), title:text().notNull(), type:text().notNull(), system:text().notNull().default('General'), priority:text().notNull(), responsible:text().notNull().default(''), status:text().notNull(), due_date:text(), due_hours:real(), due_km:real(), scheduled_date:text(), started_at:text(), completed_at:text(), completed_hours:real(), completed_km:real(), notes:text().notNull().default(''), checklist:text().notNull().default('[]'), estimate_cents:integer().notNull().default(0), created_at:text().notNull() });
export const expenses = sqliteTable('expenses', { id:text().primaryKey(), workspace:text().notNull(), supplier_id:text().notNull().references(()=>suppliers.id), date:text().notNull(), due_date:text(), reference:text().notNull().default(''), description:text().notNull(), status:text().notNull(), exception_reason:text().notNull().default(''), return_reason:text().notNull().default(''), created_at:text().notNull(), created_by:text().notNull(), approved_at:text() });
export const expenseLines = sqliteTable('expense_lines', { id:text().primaryKey(), expense_id:text().notNull().references(()=>expenses.id), machine_id:text().notNull().references(()=>machines.id), maintenance_id:text().references(()=>maintenance.id), category:text().notNull(), description:text().notNull().default(''), amount_cents:integer().notNull(), quantity:real(), unit:text().notNull().default('') });
export const payments = sqliteTable('payments', { id:text().primaryKey(), expense_id:text().notNull().references(()=>expenses.id), date:text().notNull(), amount_cents:integer().notNull(), method:text().notNull(), reference:text().notNull().default(''), created_at:text().notNull() });
export const readings = sqliteTable('readings', { id:text().primaryKey(), machine_id:text().notNull().references(()=>machines.id), kind:text().notNull(), raw_value:real().notNull(), value:real().notNull(), segment:integer().notNull().default(0), date:text().notNull(), author:text().notNull(), note:text().notNull().default('') });
export const files = sqliteTable('files', { id:text().primaryKey(), workspace:text().notNull(), entity_type:text().notNull(), entity_id:text().notNull(), name:text().notNull(), mime:text().notNull(), size:integer().notNull(), object_key:text().notNull(), expires:text(), created_at:text().notNull() });
export const machinePhotos=sqliteTable('machine_photos',{
 machine_id:text().primaryKey().references(()=>machines.id),
 file_id:text().notNull().references(()=>files.id),
},t=>[uniqueIndex('machine_photo_file').on(t.file_id)]);
export const alertStates = sqliteTable('alert_states', { id:text().primaryKey(), workspace:text().notNull(), user_id:text().notNull(), read_at:text().notNull() });
export const audit = sqliteTable('audit', { id:text().primaryKey(), workspace:text().notNull(), actor:text().notNull(), action:text().notNull(), entity_id:text().notNull(), details:text().notNull(), created_at:text().notNull() });
export const machineAssignments=sqliteTable('machine_assignments',{
 id:text().primaryKey(),machine_id:text().notNull().references(()=>machines.id),member_id:text().notNull().references(()=>members.id),
 assigned_at:text().notNull(),revoked_at:text(),
},t=>[uniqueIndex('assignment_active').on(t.machine_id,t.member_id).where(sql`${t.revoked_at} IS NULL`)]);
export const writeGuards=sqliteTable('write_guards',{id:text().primaryKey(),valid:integer().notNull()},t=>[check('guard_valid',sql`${t.valid}=1`)]);
export const usageLogs=sqliteTable('usage_logs',{
 id:text().primaryKey(),workspace:text().notNull().references(()=>companySpaces.id),machine_id:text().notNull().references(()=>machines.id),
 member_id:text().notNull().references(()=>members.id),kind:text().notNull(),mode:text().notNull(),date:text().notNull(),
 started_at:text(),ended_at:text(),pause_minutes:integer().notNull().default(0),meter_start:real(),meter_end:real(),meter_segment:integer(),
 hours:real().notNull().default(0),location:text().notNull().default(''),notes:text().notNull().default(''),severity:text().notNull().default('normal'),
 client_created_at:text().notNull(),received_at:text().notNull(),status:text().notNull(),review_reason:text().notNull().default(''),
 reviewed_by:text(),reviewed_at:text(),payload:text().notNull(),
},t=>[
 index('usage_machine_date').on(t.machine_id,t.date),index('usage_workspace_status').on(t.workspace,t.status),
 check('usage_hours',sql`${t.hours}>=0 AND ${t.hours}<=24`),
 check('usage_kind',sql`${t.kind} IN ('usage','fault')`),check('usage_mode',sql`${t.mode} IN ('meter','manual','fault')`),
 check('usage_status',sql`${t.status} IN ('accepted','review','rejected')`),
]);
