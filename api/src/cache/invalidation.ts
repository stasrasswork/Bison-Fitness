import { deleteByPattern } from './cache.js';
import { weekRange, minskDateOf } from '../utils/dates.js';

export const scheduleKey = (label: string, roomId?: number, typeId?: number, trainerId?: number): string =>
  `schedule:week:${label}:${roomId ?? 'all'}:${typeId ?? 'all'}:${trainerId ?? 'all'}`;

export const dashKey = (name: string, ...parts: Array<string | number | undefined>): string =>
  `dash:${name}:${parts.map((p) => p ?? 'all').join(':')}`;

export function weekLabelOf(instant: Date): string {
  return weekRange(minskDateOf(instant)).label;
}

export async function invalidateScheduleWeeks(instants: Array<Date | null | undefined>): Promise<void> {
  const labels = new Set<string>();
  for (const i of instants) if (i) labels.add(weekLabelOf(i));
  await Promise.all([...labels].map((l) => deleteByPattern(`schedule:week:${l}:*`)));
}

export async function invalidateAllSchedule(): Promise<void> {
  await deleteByPattern('schedule:week:*');
}

export async function invalidateDashboards(): Promise<void> {
  await deleteByPattern('dash:*');
}

/** Booking/cancelling a booking, changing a class: invalidates the schedule of the affected week and dashboards. */
export async function invalidateAfterScheduleChange(...instants: Array<Date | null | undefined>): Promise<void> {
  await Promise.all([invalidateScheduleWeeks(instants), invalidateDashboards()]);
}
