import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';
import { Api, statusOf } from './api';
import type { Role, User } from './models';

interface AuthState {
  user: User | null;
  /** 'unknown' until the first /auth/me check finishes. */
  status: 'unknown' | 'signed-in' | 'signed-out';
}

/**
 * The signed-in user, as an NgRx SignalStore. The session itself lives in an
 * httpOnly cookie the app cannot read; this store only mirrors who the API says
 * is signed in.
 */
export const AuthStore = signalStore(
  { providedIn: 'root' },
  withState<AuthState>({ user: null, status: 'unknown' }),
  withComputed(({ user }) => ({
    role: computed(() => user()?.role ?? null),
    isManager: computed(() => user()?.role === 'MANAGER' || user()?.role === 'ADMIN'),
    seesAll: computed(() => user()?.role === 'FINANCE' || user()?.role === 'ADMIN'),
  })),
  withMethods((store, api = inject(Api)) => ({
    /** Restores the session from the cookie, once at startup. */
    async restore(): Promise<void> {
      try {
        patchState(store, { user: await api.me(), status: 'signed-in' });
      } catch (error) {
        if (statusOf(error) !== 401) console.error('Could not restore the session', error);
        patchState(store, { user: null, status: 'signed-out' });
      }
    },
    async login(email: string, password: string): Promise<void> {
      const user = await api.login(email, password);
      patchState(store, { user, status: 'signed-in' });
    },
    async logout(): Promise<void> {
      try {
        await api.logout();
      } finally {
        patchState(store, { user: null, status: 'signed-out' });
      }
    },
    /** The API answered 401: the session ended (expired, revoked, deactivated). */
    expired(): void {
      patchState(store, { user: null, status: 'signed-out' });
    },
    hasRole(...roles: Role[]): boolean {
      const role = store.user()?.role;
      return role !== undefined && roles.includes(role);
    },
  })),
);
