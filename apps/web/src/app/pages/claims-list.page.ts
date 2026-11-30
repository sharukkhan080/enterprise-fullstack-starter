import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { ClaimsStore } from '../claims/claims.store';
import type { ClaimStatus, Scope } from '../core/models';
import { Alert, MoneyPipe, StatusBadge, statusLabel } from '../ui/ui';

const TITLES: Record<Scope, string> = {
  mine: 'My claims',
  team: 'Team approvals',
  all: 'All claims',
};

const STATUSES: ClaimStatus[] = ['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'PAID'];

/**
 * One list page for three routes: the route data says which scope it shows
 * (mine, team or all) and which status it starts on.
 */
@Component({
  selector: 'app-claims-list-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, StatusBadge, MoneyPipe, Alert],
  providers: [ClaimsStore],
  template: `
    <header class="page-header">
      <h1>{{ title() }}</h1>
      @if (scope() === 'mine') {
        <a class="button primary" routerLink="/claims/new">New claim</a>
      }
    </header>

    <div class="toolbar">
      <label for="status">Status</label>
      <!-- [selected] per option, not [value] on the select: options rendered by @for
           do not exist yet when a select-level value is applied. -->
      <select id="status" (change)="filter($event)">
        <option value="" [selected]="!store.status()">All statuses</option>
        @for (s of statuses; track s) {
          <option [value]="s" [selected]="store.status() === s">{{ label(s) }}</option>
        }
      </select>
      <span class="muted" aria-live="polite">
        {{
          store.loading() ? 'Loading…' : store.total() + ' claim' + (store.total() === 1 ? '' : 's')
        }}
      </span>
    </div>

    @if (store.error(); as message) {
      <app-alert kind="error">{{ message }}</app-alert>
    }

    @if (!store.loading() && store.items().length === 0 && !store.error()) {
      <p class="empty">
        @if (scope() === 'mine') {
          No claims yet. <a routerLink="/claims/new">Create your first claim</a>.
        } @else {
          Nothing here right now.
        }
      </p>
    } @else {
      <table class="claims">
        <caption class="sr-only">
          {{
            title()
          }}
        </caption>
        <thead>
          <tr>
            <th scope="col">Claim</th>
            @if (scope() !== 'mine') {
              <th scope="col">Employee</th>
            }
            <th scope="col">Date</th>
            <th scope="col" class="num">Amount</th>
            <th scope="col">Status</th>
          </tr>
        </thead>
        <tbody>
          @for (claim of store.items(); track claim.id) {
            <tr>
              <td data-label="Claim">
                <a [routerLink]="['/claims', claim.id]">{{ claim.title }}</a>
              </td>
              @if (scope() !== 'mine') {
                <td data-label="Employee">{{ claim.owner.name }}</td>
              }
              <td data-label="Date">{{ claim.expenseDate }}</td>
              <td data-label="Amount" class="num">
                {{ claim.amountCents | money: claim.currency }}
              </td>
              <td data-label="Status"><app-status-badge [status]="claim.status" /></td>
            </tr>
          }
        </tbody>
      </table>
    }

    @if (store.pages() > 1) {
      <nav class="pager" aria-label="Pages">
        <button
          type="button"
          [disabled]="!store.hasPrevious()"
          (click)="store.goTo(store.page() - 1)"
        >
          Previous
        </button>
        <span>Page {{ store.page() }} of {{ store.pages() }}</span>
        <button type="button" [disabled]="!store.hasNext()" (click)="store.goTo(store.page() + 1)">
          Next
        </button>
      </nav>
    }
  `,
  styles: `
    .toolbar {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      margin-bottom: 1rem;
      flex-wrap: wrap;
    }
    .claims {
      width: 100%;
      border-collapse: collapse;
    }
    th,
    td {
      text-align: left;
      padding: 0.7rem 0.5rem;
      border-bottom: 1px solid var(--border);
    }
    th {
      font-size: 0.8rem;
      color: var(--muted);
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .num {
      text-align: right;
      font-variant-numeric: tabular-nums;
    }
    .pager {
      display: flex;
      gap: 1rem;
      align-items: center;
      justify-content: center;
      margin-top: 1rem;
    }
    @media (max-width: 640px) {
      thead {
        display: none;
      }
      tr {
        display: block;
        padding: 0.75rem 0;
        border-bottom: 1px solid var(--border);
      }
      td {
        display: flex;
        justify-content: space-between;
        border: 0;
        padding: 0.2rem 0;
      }
      td::before {
        content: attr(data-label);
        color: var(--muted);
        font-size: 0.85rem;
      }
      .num {
        text-align: right;
      }
    }
  `,
})
export class ClaimsListPage {
  /** From the route's data (missing values arrive as undefined). */
  readonly scope = input<Scope | undefined>();
  readonly initialStatus = input<ClaimStatus | undefined>();

  protected readonly store = inject(ClaimsStore);
  protected readonly statuses = STATUSES;
  protected readonly label = statusLabel;

  constructor() {
    effect(() => {
      const scope = this.scope() ?? 'mine';
      const status = this.initialStatus() ?? null;
      untracked(() => void this.store.show(scope, status));
    });
  }

  protected title(): string {
    return TITLES[this.scope() ?? 'mine'];
  }

  protected filter(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    void this.store.filter(value ? (value as ClaimStatus) : null);
  }
}
