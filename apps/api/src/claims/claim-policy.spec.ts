import type { AuthUser } from '../auth/auth.types';
import type { ClaimStatus, Role } from '../generated/prisma/client';
import {
  availableActions,
  canDelete,
  canEdit,
  canView,
  decide,
  type ClaimAction,
} from './claim-policy';

const person = (id: string, role: Role, managerId: string | null = null): AuthUser => ({
  id,
  email: `${id}@example.com`,
  name: id,
  role,
  managerId,
});

const employee = person('erin', 'EMPLOYEE', 'maya');
const peer = person('eli', 'EMPLOYEE', 'maya');
const manager = person('maya', 'MANAGER', 'alex');
const otherManager = person('omar', 'MANAGER', 'alex');
const finance = person('farah', 'FINANCE', 'alex');
const admin = person('alex', 'ADMIN');

const claim = (status: ClaimStatus, ownerId = 'erin', ownerManagerId: string | null = 'maya') => ({
  ownerId,
  ownerManagerId,
  status,
});

describe('who can see a claim', () => {
  it('owner, the owner’s manager, finance and admin; not peers or other managers', () => {
    const c = claim('SUBMITTED');
    expect([employee, manager, finance, admin].map((u) => canView(u, c))).toEqual([
      true,
      true,
      true,
      true,
    ]);
    expect([peer, otherManager].map((u) => canView(u, c))).toEqual([false, false]);
  });
});

describe('editing and deleting', () => {
  it('only the owner edits, and only drafts or rejected claims', () => {
    expect(canEdit(employee, claim('DRAFT'))).toBe(true);
    expect(canEdit(employee, claim('REJECTED'))).toBe(true);
    for (const status of ['SUBMITTED', 'APPROVED', 'PAID'] as const) {
      expect(canEdit(employee, claim(status))).toBe(false);
    }
    expect(canEdit(manager, claim('DRAFT'))).toBe(false);
  });

  it('only drafts can be deleted, by their owner', () => {
    expect(canDelete(employee, claim('DRAFT'))).toBe(true);
    expect(canDelete(employee, claim('REJECTED'))).toBe(false);
    expect(canDelete(admin, claim('DRAFT'))).toBe(false);
  });
});

describe('transitions', () => {
  const allowed = (
    action: ClaimAction,
    user: AuthUser,
    status: ClaimStatus,
    ownerId?: string,
    ownerManagerId?: string | null,
  ) => decide(action, user, claim(status, ownerId, ownerManagerId)).allowed;

  it('follows the state machine', () => {
    expect(decide('submit', employee, claim('DRAFT'))).toEqual({ allowed: true, to: 'SUBMITTED' });
    expect(decide('submit', employee, claim('REJECTED'))).toEqual({
      allowed: true,
      to: 'SUBMITTED',
    });
    expect(decide('approve', manager, claim('SUBMITTED'))).toEqual({
      allowed: true,
      to: 'APPROVED',
    });
    expect(decide('reject', manager, claim('SUBMITTED'))).toEqual({
      allowed: true,
      to: 'REJECTED',
    });
    expect(decide('pay', finance, claim('APPROVED'))).toEqual({ allowed: true, to: 'PAID' });
  });

  it('refuses steps the status does not allow, with a clear message', () => {
    expect(decide('approve', manager, claim('DRAFT'))).toEqual({
      allowed: false,
      reason: 'invalid-state',
      message: 'A draft claim cannot be approved.',
    });
    expect(decide('submit', employee, claim('PAID'))).toMatchObject({
      reason: 'invalid-state',
      message: 'A paid claim cannot be submitted.',
    });
    expect(allowed('pay', finance, 'SUBMITTED')).toBe(false);
  });

  it('keeps duties separate', () => {
    // Only the owner's own manager approves; not another manager, finance or admin.
    expect(allowed('approve', otherManager, 'SUBMITTED')).toBe(false);
    expect(allowed('approve', finance, 'SUBMITTED')).toBe(false);
    expect(allowed('approve', admin, 'SUBMITTED')).toBe(false);
    // Nobody approves their own claim, even as their own (misconfigured) manager.
    expect(allowed('approve', manager, 'SUBMITTED', 'maya', 'maya')).toBe(false);
    // Finance cannot pay their own claim; only the owner submits.
    expect(allowed('pay', finance, 'APPROVED', 'farah', 'alex')).toBe(false);
    expect(allowed('submit', manager, 'DRAFT')).toBe(false);
    expect(decide('approve', employee, claim('SUBMITTED'))).toMatchObject({ reason: 'forbidden' });
  });

  it('lists exactly the actions available now', () => {
    expect(availableActions(employee, claim('DRAFT'))).toEqual(['submit']);
    expect(availableActions(manager, claim('SUBMITTED'))).toEqual(['approve', 'reject']);
    expect(availableActions(finance, claim('APPROVED'))).toEqual(['pay']);
    expect(availableActions(employee, claim('PAID'))).toEqual([]);
  });
});
