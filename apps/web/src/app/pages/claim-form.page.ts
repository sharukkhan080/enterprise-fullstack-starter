import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  type OnInit,
  signal,
} from '@angular/core';
import {
  type AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  type ValidationErrors,
  Validators,
} from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { fromCents, toCents, today } from '../claims/amount';
import { Api, errorMessage, statusOf } from '../core/api';
import { CATEGORIES, type ClaimCategory, type ClaimInput } from '../core/models';
import { Alert } from '../ui/ui';

function amountValidator(control: AbstractControl<string>): ValidationErrors | null {
  return control.value && toCents(control.value) === null ? { amount: true } : null;
}

function notFuture(control: AbstractControl<string>): ValidationErrors | null {
  return control.value && control.value > today() ? { future: true } : null;
}

/** Create a claim (no id) or edit a draft / rejected one (with id). */
@Component({
  selector: 'app-claim-form-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, Alert],
  template: `
    <section class="card narrow">
      <h1>{{ id() ? 'Edit claim' : 'New claim' }}</h1>
      @if (error(); as message) {
        <app-alert kind="error">{{ message }}</app-alert>
      }
      <form [formGroup]="form" (ngSubmit)="save()" novalidate>
        <label for="title">What was it for?</label>
        <input
          id="title"
          formControlName="title"
          maxlength="120"
          [attr.aria-invalid]="invalid('title')"
          aria-describedby="title-error"
        />
        @if (invalid('title')) {
          <p class="field-error" id="title-error">
            Give the claim a title of at least 3 characters.
          </p>
        }

        <div class="row">
          <div>
            <label for="category">Category</label>
            <select id="category" formControlName="category">
              @for (c of categories; track c) {
                <option [value]="c">{{ c.charAt(0) + c.slice(1).toLowerCase() }}</option>
              }
            </select>
          </div>
          <div>
            <label for="amount">Amount (USD)</label>
            <input
              id="amount"
              formControlName="amount"
              inputmode="decimal"
              placeholder="42.50"
              [attr.aria-invalid]="invalid('amount')"
              aria-describedby="amount-error"
            />
            @if (invalid('amount')) {
              <p class="field-error" id="amount-error">Enter an amount like 42.50.</p>
            }
          </div>
          <div>
            <label for="expenseDate">Date</label>
            <input
              id="expenseDate"
              type="date"
              formControlName="expenseDate"
              [max]="maxDate"
              [attr.aria-invalid]="invalid('expenseDate')"
              aria-describedby="date-error"
            />
            @if (invalid('expenseDate')) {
              <p class="field-error" id="date-error">
                Pick the date of the expense (not in the future).
              </p>
            }
          </div>
        </div>

        <label for="description">Details <span class="muted">(optional)</span></label>
        <textarea
          id="description"
          formControlName="description"
          rows="3"
          maxlength="1000"
        ></textarea>

        <div class="actions">
          <button type="submit" class="primary" [disabled]="busy()">
            {{ busy() ? 'Saving…' : id() ? 'Save changes' : 'Save draft' }}
          </button>
          <a class="button" [routerLink]="id() ? ['/claims', id()] : ['/claims']">Cancel</a>
        </div>
      </form>
    </section>
  `,
  styles: `
    form {
      display: grid;
      gap: 0.4rem;
    }
    .row {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 0.75rem;
    }
    .row > div {
      display: grid;
      gap: 0.4rem;
      align-content: start;
    }
    .actions {
      display: flex;
      gap: 0.75rem;
      margin-top: 1rem;
    }
  `,
})
export class ClaimFormPage implements OnInit {
  /** Route parameter: present when editing. */
  readonly id = input<string>();

  private readonly api = inject(Api);
  private readonly router = inject(Router);
  private version = 1;
  protected readonly categories = CATEGORIES;
  protected readonly maxDate = today();
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly form = inject(NonNullableFormBuilder).group({
    title: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(120)]],
    category: ['TRAVEL' as ClaimCategory, Validators.required],
    amount: ['', [Validators.required, amountValidator]],
    expenseDate: [today(), [Validators.required, notFuture]],
    description: [''],
  });

  async ngOnInit(): Promise<void> {
    const id = this.id();
    if (!id) return;
    try {
      const claim = await this.api.claim(id);
      if (!claim.canEdit) {
        await this.router.navigate(['/claims', id]);
        return;
      }
      this.version = claim.version;
      this.form.setValue({
        title: claim.title,
        category: claim.category,
        amount: fromCents(claim.amountCents),
        expenseDate: claim.expenseDate,
        description: claim.description,
      });
    } catch (error) {
      this.error.set(errorMessage(error, 'Could not load the claim.'));
    }
  }

  protected invalid(name: keyof typeof this.form.controls): boolean {
    const control = this.form.controls[name];
    return control.invalid && (control.touched || control.dirty);
  }

  protected async save(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const value = this.form.getRawValue();
    const input: ClaimInput = {
      title: value.title,
      category: value.category,
      amountCents: toCents(value.amount) ?? 0,
      expenseDate: value.expenseDate,
      description: value.description,
    };
    this.busy.set(true);
    this.error.set(null);
    try {
      const id = this.id();
      const claim = id
        ? await this.api.update(id, this.version, input)
        : await this.api.create(input);
      await this.router.navigate(['/claims', claim.id]);
    } catch (error) {
      this.error.set(
        statusOf(error) === 409
          ? 'Someone changed this claim while you were editing. Reload the page to see the latest version.'
          : errorMessage(error, 'Could not save the claim.'),
      );
    } finally {
      this.busy.set(false);
    }
  }
}
