import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type {
  Claim,
  ClaimAction,
  ClaimEvent,
  ClaimInput,
  ClaimPage,
  ClaimStatus,
  Scope,
  User,
} from './models';

/** The API's error format (RFC 9457 problem details). */
interface Problem {
  status: number;
  detail?: string;
  errors?: string[];
}

/** A readable message from any failed request. */
export function errorMessage(
  error: unknown,
  fallback = 'Something went wrong. Try again.',
): string {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 0) return 'Cannot reach the server. Check your connection.';
    const problem = error.error as Partial<Problem> | null;
    if (problem?.errors?.length) return problem.errors.join('. ');
    if (problem?.detail) return problem.detail;
  }
  return fallback;
}

export function statusOf(error: unknown): number | null {
  return error instanceof HttpErrorResponse ? error.status : null;
}

/** Typed calls to the API. Components and stores never build URLs themselves. */
@Injectable({ providedIn: 'root' })
export class Api {
  private readonly http = inject(HttpClient);

  login(email: string, password: string): Promise<User> {
    return firstValueFrom(this.http.post<User>('/api/auth/login', { email, password }));
  }

  logout(): Promise<void> {
    return firstValueFrom(this.http.post<void>('/api/auth/logout', {}));
  }

  me(): Promise<User> {
    return firstValueFrom(this.http.get<User>('/api/auth/me'));
  }

  claims(scope: Scope, status: ClaimStatus | null, page: number): Promise<ClaimPage> {
    let params = new HttpParams().set('scope', scope).set('page', page);
    if (status) params = params.set('status', status);
    return firstValueFrom(this.http.get<ClaimPage>('/api/claims', { params }));
  }

  claim(id: string): Promise<Claim> {
    return firstValueFrom(this.http.get<Claim>(`/api/claims/${id}`));
  }

  events(id: string): Promise<ClaimEvent[]> {
    return firstValueFrom(this.http.get<ClaimEvent[]>(`/api/claims/${id}/events`));
  }

  create(input: ClaimInput): Promise<Claim> {
    return firstValueFrom(this.http.post<Claim>('/api/claims', input));
  }

  update(id: string, version: number, input: Partial<ClaimInput>): Promise<Claim> {
    return firstValueFrom(this.http.patch<Claim>(`/api/claims/${id}`, { ...input, version }));
  }

  remove(id: string, version: number): Promise<void> {
    return firstValueFrom(this.http.delete<void>(`/api/claims/${id}`, { body: { version } }));
  }

  act(id: string, action: ClaimAction, version: number, note?: string): Promise<Claim> {
    return firstValueFrom(
      this.http.post<Claim>(`/api/claims/${id}/${action}`, { version, ...(note ? { note } : {}) }),
    );
  }
}
