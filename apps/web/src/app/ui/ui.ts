import { ChangeDetectionStrategy, Component, input, Pipe, type PipeTransform } from '@angular/core';
import type { ClaimStatus } from '../core/models';

/** Integer minor units to a currency string: 4250, "USD" → "$42.50". */
@Pipe({ name: 'money' })
export class MoneyPipe implements PipeTransform {
  private readonly formats = new Map<string, Intl.NumberFormat>();

  transform(cents: number, currency = 'USD'): string {
    let format = this.formats.get(currency);
    if (!format) {
      format = new Intl.NumberFormat('en-US', { style: 'currency', currency });
      this.formats.set(currency, format);
    }
    return format.format(cents / 100);
  }
}

const LABELS: Record<ClaimStatus, string> = {
  DRAFT: 'Draft',
  SUBMITTED: 'Awaiting approval',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  PAID: 'Paid',
};

export function statusLabel(status: ClaimStatus): string {
  return LABELS[status];
}

/** A claim's status as a coloured label (colour is never the only cue: the text says it). */
@Component({
  selector: 'app-status-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="badge" [attr.data-status]="status()">{{ label() }}</span>`,
  styles: `
    .badge {
      display: inline-block;
      padding: 0.15rem 0.6rem;
      border-radius: 999px;
      font-size: 0.8rem;
      font-weight: 600;
      white-space: nowrap;
      background: var(--badge-bg, var(--surface-2));
      color: var(--badge-fg, var(--text));
    }
    [data-status='SUBMITTED'] {
      --badge-bg: var(--warn-bg);
      --badge-fg: var(--warn-fg);
    }
    [data-status='APPROVED'] {
      --badge-bg: var(--info-bg);
      --badge-fg: var(--info-fg);
    }
    [data-status='REJECTED'] {
      --badge-bg: var(--danger-bg);
      --badge-fg: var(--danger-fg);
    }
    [data-status='PAID'] {
      --badge-bg: var(--ok-bg);
      --badge-fg: var(--ok-fg);
    }
  `,
})
export class StatusBadge {
  readonly status = input.required<ClaimStatus>();
  protected label(): string {
    return statusLabel(this.status());
  }
}

/** An inline message. Errors are announced to screen readers as alerts. */
@Component({
  selector: 'app-alert',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<p
    class="alert"
    [class.error]="kind() === 'error'"
    [attr.role]="kind() === 'error' ? 'alert' : 'status'"
  >
    <ng-content />
  </p>`,
  styles: `
    .alert {
      margin: 0 0 1rem;
      padding: 0.75rem 1rem;
      border-radius: var(--radius);
      background: var(--info-bg);
      color: var(--info-fg);
    }
    .error {
      background: var(--danger-bg);
      color: var(--danger-fg);
    }
  `,
})
export class Alert {
  readonly kind = input<'info' | 'error'>('info');
}
