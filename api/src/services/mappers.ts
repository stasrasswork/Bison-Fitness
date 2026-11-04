import type { UserWithProfiles } from '../repositories/userRepository.js';
import { toDateOnly, money } from '../utils/dates.js';

export function toUserDto(u: UserWithProfiles) {
  return {
    id: u.id,
    email: u.email,
    role: u.role,
    fullName: u.fullName,
    phone: u.phone,
    isActive: u.isActive,
    createdAt: u.createdAt,
    clientId: u.client?.id ?? null,
    trainerId: u.trainer?.id ?? null,
  };
}

export { toDateOnly, money };
