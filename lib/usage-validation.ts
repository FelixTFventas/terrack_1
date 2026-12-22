import { z } from 'zod';
const nullableNumber=z.number().finite().min(0).max(1e9).nullable();
export const usageSchema=z.object({
 id:z.string().uuid(),machine_id:z.string().min(1).max(150),
 kind:z.enum(['usage','fault']),mode:z.enum(['meter','manual','fault']),
 date:z.string().max(10),
 started_at:z.string().datetime().nullable(),ended_at:z.string().datetime().nullable(),
 pause_minutes:z.number().int().min(0).max(1440),
 meter_start:nullableNumber,meter_end:nullableNumber,meter_segment:z.number().int().min(0).nullable(),
 declared_hours:z.number().finite().min(0).max(24).nullable(),
 location:z.string().trim().max(300),notes:z.string().trim().max(3000),
 severity:z.enum(['normal','high']),client_created_at:z.string().datetime(),
});
