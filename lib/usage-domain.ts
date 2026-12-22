// Pure validation shared by the device, API and tests. All work dates use Bogotá.
export type UsageInput = {
 id: string;
 machine_id: string;
 kind: 'usage' | 'fault';
 mode: 'meter' | 'manual' | 'fault';
 date: string;
 started_at: string | null;
 ended_at: string | null;
 pause_minutes: number;
 meter_start: number | null;
 meter_end: number | null;
 meter_segment: number | null;
 declared_hours: number | null;
 location: string;
 notes: string;
 severity: 'normal' | 'high';
 client_created_at: string;
};

export function bogotaDate(value: string | Date): string {
 return new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit',
 }).format(new Date(value));
}

export function validDate(value: string): boolean {
 if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
 const d = new Date(value + 'T12:00:00Z');
 return Number.isFinite(d.valueOf()) && d.toISOString().slice(0, 10) === value;
}

export function usageHours(input: UsageInput, at = new Date()): number {
 if (!validDate(input.date) || input.date > bogotaDate(at)) throw new Error('La fecha debe ser válida y no puede estar en el futuro.');
 if (input.kind === 'fault') {
  if (input.mode !== 'fault' || input.notes.trim().length < 5) throw new Error('Describe la falla con al menos cinco caracteres.');
  return 0;
 }
 if (input.mode !== 'manual' && input.mode !== 'meter') throw new Error('Selecciona una modalidad de uso válida.');
 if (!Number.isInteger(input.pause_minutes) || input.pause_minutes < 0) throw new Error('Revisa los minutos de pausa.');
 let duration: number | null = null;
 if (input.started_at || input.ended_at) {
  if (!input.started_at || !input.ended_at) throw new Error('Indica el inicio y el final de la jornada.');
  const start = Date.parse(input.started_at), end = Date.parse(input.ended_at);
  duration = (end - start) / 3600000;
  if (!Number.isFinite(duration) || duration <= 0 || duration > 24) throw new Error('La jornada debe durar entre cero y 24 horas.');
  if (end > at.valueOf() + 60000) throw new Error('No puedes registrar una jornada que todavía no ha terminado.');
  if (bogotaDate(input.started_at) !== input.date) throw new Error('La fecha debe coincidir con el inicio de la jornada en Colombia.');
  if (input.pause_minutes / 60 >= duration) throw new Error('Las pausas deben ser menores que la duración de la jornada.');
 }
 let hours: number;
 if (input.mode === 'meter') {
  if (input.meter_start === null || input.meter_end === null ||
   !Number.isFinite(input.meter_start) || !Number.isFinite(input.meter_end) ||
   input.meter_start < 0 || input.meter_end < input.meter_start) throw new Error('Revisa las lecturas inicial y final del horómetro.');
  if (duration === null) throw new Error('Indica el horario para detectar jornadas superpuestas.');
  hours = input.meter_end - input.meter_start;
  if (hours > duration + 0.1) throw new Error('El uso del horómetro supera la duración de la jornada.');
 } else if (duration !== null) {
  hours = duration - input.pause_minutes / 60;
 } else {
  if (input.declared_hours === null || !Number.isFinite(input.declared_hours) || input.notes.trim().length < 5) throw new Error('Indica las horas y justifica el registro manual.');
  if (input.pause_minutes) throw new Error('Las horas directas ya deben descontar las pausas.');
  hours = input.declared_hours;
 }
 if (!Number.isFinite(hours) || hours <= 0 || hours > 24) throw new Error('El uso debe ser mayor que cero y no superar 24 horas.');
 return Math.round(hours * 1000) / 1000;
}

export function overlaps(
 a: Pick<UsageInput, 'date' | 'started_at' | 'ended_at'>,
 b: Pick<UsageInput, 'date' | 'started_at' | 'ended_at'>,
): boolean {
 if (!a.started_at || !b.started_at) return a.date === b.date;
 return a.started_at < (b.ended_at || '') && (a.ended_at || '') > b.started_at;
}
