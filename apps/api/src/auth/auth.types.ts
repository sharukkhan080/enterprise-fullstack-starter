import type { Role } from '../generated/prisma/client';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  managerId: string | null;
}

export const SESSION_COOKIE = 'session';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace -- Express's own extension point
  namespace Express {
    interface Request {
      /** Set by AuthGuard for authenticated requests. */
      user?: AuthUser;
    }
  }
}
