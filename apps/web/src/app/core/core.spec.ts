import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, type UrlTree } from '@angular/router';
import { ClaimsStore } from '../claims/claims.store';
import { safeRedirect } from '../pages/login.page';
import { MoneyPipe } from '../ui/ui';
import { AuthStore } from './auth.store';
import { roleGuard } from './guards';
import type { ClaimPage, User } from './models';

const maya: User = {
  id: 'm',
  email: 'm@example.com',
  name: 'Maya',
  role: 'MANAGER',
  managerId: null,
};

function setup() {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), ClaimsStore],
  });
  return { http: TestBed.inject(HttpTestingController) };
}

describe('safeRedirect', () => {
  it('keeps paths inside the app and refuses anything else', () => {
    expect(safeRedirect('/approvals')).toBe('/approvals');
    expect(safeRedirect(undefined)).toBe('/claims');
    for (const bad of ['https://evil.example', '//evil.example', '/\\evil.example', 'claims']) {
      expect(safeRedirect(bad), bad).toBe('/claims');
    }
  });
});

describe('MoneyPipe', () => {
  it('formats integer cents as currency', () => {
    const pipe = new MoneyPipe();
    expect(pipe.transform(4250)).toBe('$42.50');
    expect(pipe.transform(125000, 'EUR')).toBe('€1,250.00');
  });
});

describe('AuthStore and roleGuard', () => {
  it('signs in, exposes the role, and lets the guard decide', async () => {
    const { http } = setup();
    const auth = TestBed.inject(AuthStore);
    const login = auth.login('m@example.com', 'secret');
    http.expectOne('/api/auth/login').flush(maya);
    await login;
    expect(auth.status()).toBe('signed-in');
    expect(auth.isManager()).toBe(true);
    expect(auth.seesAll()).toBe(false);

    const run = (roles: Parameters<typeof roleGuard>) =>
      TestBed.runInInjectionContext(() => roleGuard(...roles)({} as never, {} as never));
    expect(run(['MANAGER', 'ADMIN'])).toBe(true);
    const redirect = run(['FINANCE']) as UrlTree;
    expect(TestBed.inject(Router).serializeUrl(redirect)).toBe('/claims');
  });

  it('treats a 401 on startup as signed out', async () => {
    const { http } = setup();
    const auth = TestBed.inject(AuthStore);
    const restore = auth.restore();
    http
      .expectOne('/api/auth/me')
      .flush({ status: 401 }, { status: 401, statusText: 'Unauthorized' });
    await restore;
    expect(auth.status()).toBe('signed-out');
    expect(auth.user()).toBeNull();
  });
});

describe('ClaimsStore', () => {
  const page = (title: string): ClaimPage => ({
    items: [{ id: title, title } as ClaimPage['items'][number]],
    total: 41,
    page: 1,
    pageSize: 20,
  });

  it('loads with the chosen filters and computes paging', async () => {
    const { http } = setup();
    const store = TestBed.inject(ClaimsStore);
    const done = store.show('team', 'SUBMITTED');
    const req = http.expectOne((r) => r.url === '/api/claims');
    expect(req.request.params.get('scope')).toBe('team');
    expect(req.request.params.get('status')).toBe('SUBMITTED');
    req.flush(page('a'));
    await done;
    expect(store.items().map((c) => c.title)).toEqual(['a']);
    expect(store.pages()).toBe(3);
    expect(store.hasNext()).toBe(true);
    expect(store.hasPrevious()).toBe(false);
  });

  it('ignores a slow response that arrives after a newer request', async () => {
    const { http } = setup();
    const store = TestBed.inject(ClaimsStore);
    const first = store.filter('DRAFT');
    const second = store.filter('PAID');
    const [old, fresh] = http.match((r) => r.url === '/api/claims');
    fresh!.flush(page('fresh'));
    old!.flush(page('stale'));
    await Promise.all([first, second]);
    expect(store.items().map((c) => c.title)).toEqual(['fresh']);
    expect(store.loading()).toBe(false);
  });

  it('shows a readable error from problem details', async () => {
    const { http } = setup();
    const store = TestBed.inject(ClaimsStore);
    const done = store.show('all');
    http
      .expectOne((r) => r.url === '/api/claims')
      .flush(
        { status: 403, detail: 'Only finance and admins can list all claims' },
        { status: 403, statusText: 'Forbidden' },
      );
    await done;
    expect(store.error()).toBe('Only finance and admins can list all claims');
  });
});
