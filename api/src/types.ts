import type { Role } from '@prisma/client';

export interface AuthUser {
  id: number;
  role: Role;
  clientId: number | null;
  trainerId: number | null;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}
