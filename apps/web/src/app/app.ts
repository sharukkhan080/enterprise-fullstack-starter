import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthStore } from './core/auth.store';
import type { Role } from './core/models';

interface NavItem {
  path: string;
  label: string;
  roles: Role[] | null;
}

const NAV: NavItem[] = [
  { path: '/claims', label: 'My claims', roles: null },
  { path: '/approvals', label: 'Approvals', roles: ['MANAGER', 'ADMIN'] },
  { path: '/all', label: 'All claims', roles: ['FINANCE', 'ADMIN'] },
];

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <a class="skip-link" href="#main">Skip to main content</a>
    <header class="shell-header">
      <a class="brand" routerLink="/claims">Expenses</a>
      @if (auth.user(); as user) {
        <nav aria-label="Main">
          @for (item of nav(); track item.path) {
            <a
              [routerLink]="item.path"
              routerLinkActive="active"
              [routerLinkActiveOptions]="{ exact: true }"
              ariaCurrentWhenActive="page"
              >{{ item.label }}</a
            >
          }
        </nav>
        <div class="who">
          <span
            >{{ user.name }} <span class="role">{{ user.role.toLowerCase() }}</span></span
          >
          <button type="button" class="link" (click)="logout()">Sign out</button>
        </div>
      }
    </header>
    <main id="main" tabindex="-1">
      <router-outlet />
    </main>
  `,
})
export class App {
  protected readonly auth = inject(AuthStore);
  private readonly router = inject(Router);

  protected readonly nav = computed(() => {
    const role = this.auth.role();
    return NAV.filter((item) => !item.roles || (role !== null && item.roles.includes(role)));
  });

  protected async logout(): Promise<void> {
    await this.auth.logout();
    await this.router.navigate(['/login']);
  }
}
