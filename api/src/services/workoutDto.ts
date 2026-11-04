import type { WorkoutRow } from '../repositories/workoutRepository.js';

export interface WorkoutDto {
  id: number;
  startTime: string;
  endTime: string;
  capacity: number;
  booked: number;
  free: number;
  status: string;
  type: { id: number; name: string; isPersonal: boolean; serviceId: number };
  room: { id: number; name: string };
  trainer: { id: number; fullName: string; specialization: string };
}

export function toWorkoutDto(r: WorkoutRow): WorkoutDto {
  return {
    id: r.id,
    startTime: r.start_time.toISOString(),
    endTime: r.end_time.toISOString(),
    capacity: r.capacity,
    booked: r.booked,
    free: r.status === 'SCHEDULED' ? Math.max(r.free, 0) : 0,
    status: r.status,
    type: { id: r.type_id, name: r.type_name, isPersonal: r.is_personal, serviceId: r.service_id },
    room: { id: r.room_id, name: r.room_name },
    trainer: { id: r.trainer_id, fullName: r.trainer_name, specialization: r.specialization },
  };
}
