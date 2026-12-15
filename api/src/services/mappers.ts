import type { UserWithProfiles } from '../repositories/userRepository.js';

export function toUserDto(u: UserWithProfiles) {
  return {
    id: u.id,
    email: u.email,
    role: u.role,
    fullName: u.fullName,
    phone: u.phone,
    isActive: u.isActive,
    createdAt: u.createdAt,
    locale: u.locale,
    clientId: u.client?.id ?? null,
    trainerId: u.trainer?.id ?? null,
  };
}
