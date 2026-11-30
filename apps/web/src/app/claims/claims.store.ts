import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';
import { Api, errorMessage } from '../core/api';
import type { Claim, ClaimStatus, Scope } from '../core/models';

interface ClaimsState {
  scope: Scope;
  status: ClaimStatus | null;
  page: number;
  pageSize: number;
  items: Claim[];
  total: number;
  loading: boolean;
  error: string | null;
}

const initial: ClaimsState = {
  scope: 'mine',
  status: null,
  page: 1,
  pageSize: 20,
  items: [],
  total: 0,
  loading: false,
  error: null,
};

/**
 * The claims list: filters, paging and results in one SignalStore. Each change
 * of filter reloads; a request counter discards responses that arrive after a
 * newer request started, so a slow old answer never overwrites a fresh one.
 */
export const ClaimsStore = signalStore(
  withState(initial),
  withComputed(({ page, pageSize, total }) => ({
    pages: computed(() => Math.max(1, Math.ceil(total() / pageSize()))),
    hasPrevious: computed(() => page() > 1),
    hasNext: computed(() => page() * pageSize() < total()),
  })),
  withMethods((store, api = inject(Api)) => {
    let latest = 0;
    const load = async (): Promise<void> => {
      const request = ++latest;
      patchState(store, { loading: true, error: null });
      try {
        const result = await api.claims(store.scope(), store.status(), store.page());
        if (request !== latest) return;
        patchState(store, { items: result.items, total: result.total, loading: false });
      } catch (error) {
        if (request !== latest) return;
        patchState(store, { loading: false, error: errorMessage(error, 'Could not load claims.') });
      }
    };
    return {
      load,
      show(scope: Scope, status: ClaimStatus | null = null): Promise<void> {
        patchState(store, { scope, status, page: 1 });
        return load();
      },
      filter(status: ClaimStatus | null): Promise<void> {
        patchState(store, { status, page: 1 });
        return load();
      },
      goTo(page: number): Promise<void> {
        patchState(store, { page });
        return load();
      },
    };
  }),
);
