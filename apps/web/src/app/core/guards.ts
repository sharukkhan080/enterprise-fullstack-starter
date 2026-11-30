import { HttpErrorResponse, type HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { type CanActivateFn, Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { AuthStore } from './auth.store';
import type { Role } from './models';

/** Signed-in users only; others go to the login page and come back afterwards. */
export const authGuard: CanActivateFn = async (_, state) => {
  const auth = inject(AuthStore);
  if (auth.status() === 'unknown') await auth.restore();
  if (auth.status() === 'signed-in') return true;
  return inject(Router).createUrlTree(['/login'], { queryParams: { next: state.url } });
};

/**
 * Only these roles see the page. This is for navigation only: the API enforces
 * the same rules, so a hidden page is never the only protection.
 */
export const roleGuard =
  (...roles: Role[]): CanActivateFn =>
  () =>
    inject(AuthStore).hasRole(...roles) || inject(Router).createUrlTree(['/claims']);

/** Any 401 from the API (other than the startup check) ends the session in the app. */
export const sessionExpiredInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthStore);
  const router = inject(Router);
  return next(req).pipe(
    catchError((error: unknown) => {
      const authCall = req.url.startsWith('/api/auth/');
      if (error instanceof HttpErrorResponse && error.status === 401 && !authCall) {
        auth.expired();
        void router.navigate(['/login'], { queryParams: { next: router.url, expired: 1 } });
      }
      return throwError(() => error);
    }),
  );
};
