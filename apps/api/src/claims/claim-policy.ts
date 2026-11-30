import type { ClaimStatus, Role } from '../generated/prisma/client';
import type { AuthUser } from '../auth/auth.types';

/**
 * The business rules for expense claims, as pure functions: no framework and no
 * database, so every rule is unit-tested directly. Controllers and services ask
 * these functions; they never re-implement a rule.
 *
 *   DRAFT ──submit──▶ SUBMITTED ──approve──▶ APPROVED ──pay──▶ PAID
 *     ▲                   │
 *     │                reject (note required)
 *     │                   ▼
 *     └──(edit)──── REJECTED ──submit──▶ SUBMITTED
 *
 * Separation of duties: approval belongs to the owner's manager and payment to
 * finance; nobody approves or pays their own claim.
 */

export type ClaimAction = 'submit' | 'approve' | 'reject' | 'pay';

export interface ClaimFacts {
  ownerId: string;
  /** The owner's manager at the time of the check. */
  ownerManagerId: string | null;
  status: ClaimStatus;
}

export const TRANSITIONS: Record<ClaimAction, { from: ClaimStatus[]; to: ClaimStatus }> = {
  submit: { from: ['DRAFT', 'REJECTED'], to: 'SUBMITTED' },
  approve: { from: ['SUBMITTED'], to: 'APPROVED' },
  reject: { from: ['SUBMITTED'], to: 'REJECTED' },
  pay: { from: ['APPROVED'], to: 'PAID' },
};

const PAST: Record<ClaimAction, string> = {
  submit: 'submitted',
  approve: 'approved',
  reject: 'rejected',
  pay: 'paid',
};

const SEE_ALL: Role[] = ['FINANCE', 'ADMIN'];

export function canView(user: AuthUser, claim: ClaimFacts): boolean {
  return (
    claim.ownerId === user.id || claim.ownerManagerId === user.id || SEE_ALL.includes(user.role)
  );
}

export function canEdit(user: AuthUser, claim: ClaimFacts): boolean {
  return claim.ownerId === user.id && (claim.status === 'DRAFT' || claim.status === 'REJECTED');
}

export function canDelete(user: AuthUser, claim: ClaimFacts): boolean {
  return claim.ownerId === user.id && claim.status === 'DRAFT';
}

/** Who may perform the action, ignoring the claim's current status. */
export function isActor(action: ClaimAction, user: AuthUser, claim: ClaimFacts): boolean {
  switch (action) {
    case 'submit':
      return claim.ownerId === user.id;
    case 'approve':
    case 'reject':
      return claim.ownerManagerId === user.id && claim.ownerId !== user.id;
    case 'pay':
      return user.role === 'FINANCE' && claim.ownerId !== user.id;
  }
}

export type Decision =
  | { allowed: true; to: ClaimStatus }
  | { allowed: false; reason: 'forbidden' | 'invalid-state'; message: string };

export function decide(action: ClaimAction, user: AuthUser, claim: ClaimFacts): Decision {
  if (!isActor(action, user, claim)) {
    return { allowed: false, reason: 'forbidden', message: `You cannot ${action} this claim.` };
  }
  const rule = TRANSITIONS[action];
  if (!rule.from.includes(claim.status)) {
    return {
      allowed: false,
      reason: 'invalid-state',
      message: `A ${claim.status.toLowerCase()} claim cannot be ${PAST[action]}.`,
    };
  }
  return { allowed: true, to: rule.to };
}

/** Actions the user can take on the claim right now (drives the UI buttons). */
export function availableActions(user: AuthUser, claim: ClaimFacts): ClaimAction[] {
  return (Object.keys(TRANSITIONS) as ClaimAction[]).filter(
    (action) => decide(action, user, claim).allowed,
  );
}
