import { Role } from '../constants';

export interface AuthUser {
  userId: string;
  role: Role;
  /** null only for SUPER_ADMIN. Always sourced from the verified JWT. */
  schoolId: string | null;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export {};
