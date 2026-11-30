import {
  ChangeDetectionStrategy,
  Component,
  type ElementRef,
  inject,
  input,
  type OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Api, errorMessage, statusOf } from '../core/api';
import type { Claim, ClaimAction, ClaimEvent } from '../core/models';
import { Alert, MoneyPipe, StatusBadge, statusLabel } from '../ui/ui';

const ACTION_LABELS: Record<ClaimAction, string> = {
  submit: 'Submit for approval',
  approve: 'Approve',
  reject: 'Reject…',
  pay: 'Mark as paid',
};

@Component({
  selector: 'app-claim-detail-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, FormsModule, StatusBadge, MoneyPipe, Alert],
  template: `
    @if (error(); as message) {
      <app-alert kind="error">
        {{ message }}
        @if (stale()) {
          <button type="button" class="link" (click)="load()">Reload</button>
        }
      </app-alert>
    }
    @if (notice(); as message) {
      <app-alert>{{ message }}</app-alert>
    }

    @if (claim(); as c) {
      <header class="page-header">
        <div>
          <p class="muted"><a routerLink="/claims">Claims</a> / {{ c.owner.name }}</p>
          <h1>{{ c.title }}</h1>
        </div>
        <app-status-badge [status]="c.status" />
      </header>

      <section class="card">
        <dl class="facts">
          <div>
            <dt>Amount</dt>
            <dd class="amount">{{ c.amountCents | money: c.currency }}</dd>
          </div>
          <div>
            <dt>Category</dt>
            <dd>{{ c.category.charAt(0) + c.category.slice(1).toLowerCase() }}</dd>
          </div>
          <div>
            <dt>Date</dt>
            <dd>{{ c.expenseDate }}</dd>
          </div>
          <div>
            <dt>Employee</dt>
            <dd>{{ c.owner.name }}</dd>
          </div>
        </dl>
        @if (c.description) {
          <p class="description">{{ c.description }}</p>
        }

        <div class="actions">
          @for (action of c.actions; track action) {
            <button
              type="button"
              [class.primary]="action !== 'reject'"
              [class.danger]="action === 'reject'"
              [disabled]="busy()"
              (click)="action === 'reject' ? openReject() : act(action)"
            >
              {{ labels[action] }}
            </button>
          }
          @if (c.canEdit) {
            <a class="button" [routerLink]="['/claims', c.id, 'edit']">Edit</a>
          }
          @if (c.canDelete) {
            <button type="button" class="danger subtle" [disabled]="busy()" (click)="remove()">
              Delete draft
            </button>
          }
        </div>
      </section>

      <section class="card">
        <h2>History</h2>
        <ol class="timeline">
          @for (e of events(); track e.id) {
            <li>
              <strong>{{ e.fromStatus ? statusLabel(e.toStatus) : 'Created' }}</strong>
              by {{ e.actor.name }}
              <time [attr.datetime]="e.at" class="muted"
                >{{ e.at.slice(0, 16).replace('T', ' ') }} UTC</time
              >
              @if (e.note) {
                <blockquote>{{ e.note }}</blockquote>
              }
            </li>
          }
        </ol>
      </section>
    }

    <dialog #rejectDialog aria-labelledby="reject-title" (close)="note = ''">
      <form method="dialog" (submit)="$event.preventDefault(); reject()">
        <h2 id="reject-title">Reject this claim</h2>
        <label for="note">What should the employee fix?</label>
        <textarea
          id="note"
          name="note"
          rows="3"
          maxlength="500"
          [(ngModel)]="note"
          required
        ></textarea>
        <div class="actions">
          <button type="submit" class="danger" [disabled]="!note.trim() || busy()">
            Reject claim
          </button>
          <button type="button" (click)="rejectDialog.close()">Cancel</button>
        </div>
      </form>
    </dialog>
  `,
  styles: `
    .facts {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
      gap: 1rem;
      margin: 0;
    }
    dt {
      font-size: 0.8rem;
      color: var(--muted);
    }
    dd {
      margin: 0.2rem 0 0;
      font-weight: 600;
    }
    .amount {
      font-size: 1.4rem;
      font-variant-numeric: tabular-nums;
    }
    .description {
      white-space: pre-wrap;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.6rem;
      margin-top: 1.25rem;
    }
    .timeline {
      list-style: none;
      padding: 0;
      margin: 0;
      display: grid;
      gap: 0.8rem;
    }
    .timeline li {
      padding-left: 1rem;
      border-left: 3px solid var(--border);
    }
    .timeline time {
      margin-left: 0.4rem;
      font-size: 0.85rem;
    }
    blockquote {
      margin: 0.3rem 0 0;
      color: var(--muted);
    }
    dialog form {
      display: grid;
      gap: 0.5rem;
      min-width: min(420px, 80vw);
    }
  `,
})
export class ClaimDetailPage implements OnInit {
  /** Route parameter. */
  readonly id = input.required<string>();

  private readonly api = inject(Api);
  private readonly router = inject(Router);
  protected readonly rejectDialog =
    viewChild.required<ElementRef<HTMLDialogElement>>('rejectDialog');
  protected readonly labels = ACTION_LABELS;
  protected readonly statusLabel = statusLabel;
  protected readonly claim = signal<Claim | null>(null);
  protected readonly events = signal<ClaimEvent[]>([]);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly stale = signal(false);
  protected readonly notice = signal<string | null>(null);
  protected note = '';

  ngOnInit(): void {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.error.set(null);
    this.stale.set(false);
    try {
      const [claim, events] = await Promise.all([
        this.api.claim(this.id()),
        this.api.events(this.id()),
      ]);
      this.claim.set(claim);
      this.events.set(events);
    } catch (error) {
      this.error.set(
        statusOf(error) === 404
          ? 'This claim does not exist or is not yours to see.'
          : errorMessage(error),
      );
    }
  }

  protected openReject(): void {
    this.rejectDialog().nativeElement.showModal();
  }

  protected async reject(): Promise<void> {
    if (!this.note.trim()) return;
    await this.act('reject', this.note.trim());
    this.rejectDialog().nativeElement.close();
  }

  protected async act(action: ClaimAction, note?: string): Promise<void> {
    const claim = this.claim();
    if (!claim) return;
    this.busy.set(true);
    this.error.set(null);
    this.notice.set(null);
    try {
      await this.api.act(claim.id, action, claim.version, note);
      this.notice.set(
        {
          submit: 'Sent for approval.',
          approve: 'Approved.',
          reject: 'Rejected.',
          pay: 'Marked as paid.',
        }[action],
      );
      await this.load();
    } catch (error) {
      this.stale.set(statusOf(error) === 409);
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }

  protected async remove(): Promise<void> {
    const claim = this.claim();
    if (!claim || !confirm('Delete this draft? This cannot be undone.')) return;
    this.busy.set(true);
    try {
      await this.api.remove(claim.id, claim.version);
      await this.router.navigate(['/claims']);
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
