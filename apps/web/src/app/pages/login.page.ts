import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { errorMessage } from '../core/api';
import { AuthStore } from '../core/auth.store';
import { Alert } from '../ui/ui';

const DEMO_ACCOUNTS = [
  ['erin.employee@example.com', 'Employee: submits claims'],
  ['maya.manager@example.com', 'Manager: approves Erin and Eli'],
  ['farah.finance@example.com', 'Finance: pays approved claims'],
  ['alex.admin@example.com', 'Admin: sees everything'],
] as const;

/** Only same-app paths: a query parameter must never send the user to another site. */
export function safeRedirect(next: string | undefined): string {
  // "//host" and "/\host" are treated by browsers as links to another site.
  return next?.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\')
    ? next
    : '/claims';
}

@Component({
  selector: 'app-login-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, Alert],
  template: `
    <section class="card narrow">
      <h1>Sign in</h1>
      @if (expired()) {
        <app-alert>Your session ended. Sign in again to continue.</app-alert>
      }
      @if (error(); as message) {
        <app-alert kind="error">{{ message }}</app-alert>
      }
      <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <label for="email">Email</label>
        <input id="email" type="email" formControlName="email" autocomplete="username" required />
        <label for="password">Password</label>
        <input
          id="password"
          type="password"
          formControlName="password"
          autocomplete="current-password"
          required
        />
        <button type="submit" class="primary" [disabled]="busy()">
          {{ busy() ? 'Signing in…' : 'Sign in' }}
        </button>
      </form>

      <details class="demo">
        <summary>Demo accounts (local data)</summary>
        <p>Every seeded account uses the password <code>demo-password-123</code>.</p>
        <ul>
          @for (account of accounts; track account[0]) {
            <li>
              <button type="button" class="link" (click)="useAccount(account[0])">
                {{ account[0] }}
              </button>
              <span class="muted"> {{ account[1] }}</span>
            </li>
          }
        </ul>
      </details>
    </section>
  `,
  styles: `
    form {
      display: grid;
      gap: 0.5rem;
    }
    button.primary {
      margin-top: 0.75rem;
    }
    .demo {
      margin-top: 1.5rem;
    }
    .demo ul {
      padding-left: 1rem;
    }
  `,
})
export class LoginPage {
  /**
   * Query parameters, bound by the router. A missing parameter arrives as
   * undefined (the router overrides input defaults), so both are optional.
   */
  readonly next = input<string | undefined>();
  readonly expired = input<string | undefined>();

  private readonly auth = inject(AuthStore);
  private readonly router = inject(Router);
  protected readonly accounts = DEMO_ACCOUNTS;
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly form = inject(NonNullableFormBuilder).group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });

  protected useAccount(email: string): void {
    this.form.setValue({ email, password: 'demo-password-123' });
  }

  protected async submit(): Promise<void> {
    if (this.form.invalid) {
      this.error.set('Enter your email and password.');
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      const { email, password } = this.form.getRawValue();
      await this.auth.login(email, password);
      await this.router.navigateByUrl(safeRedirect(this.next()));
    } catch (error) {
      this.error.set(errorMessage(error, 'Could not sign in.'));
    } finally {
      this.busy.set(false);
    }
  }
}
