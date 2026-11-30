/** Shapes returned by the API (see /api/docs). */

export type Role = 'EMPLOYEE' | 'MANAGER' | 'FINANCE' | 'ADMIN';
export type ClaimStatus = 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'PAID';
export type ClaimCategory =
  'TRAVEL' | 'MEALS' | 'LODGING' | 'EQUIPMENT' | 'SOFTWARE' | 'TRAINING' | 'OTHER';
export type ClaimAction = 'submit' | 'approve' | 'reject' | 'pay';
export type Scope = 'mine' | 'team' | 'all';

export const CATEGORIES: ClaimCategory[] = [
  'TRAVEL',
  'MEALS',
  'LODGING',
  'EQUIPMENT',
  'SOFTWARE',
  'TRAINING',
  'OTHER',
];

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  managerId: string | null;
}

export interface Claim {
  id: string;
  title: string;
  description: string;
  category: ClaimCategory;
  amountCents: number;
  currency: string;
  expenseDate: string;
  status: ClaimStatus;
  version: number;
  owner: { id: string; name: string };
  createdAt: string;
  updatedAt: string;
  actions: ClaimAction[];
  canEdit: boolean;
  canDelete: boolean;
}

export interface ClaimPage {
  items: Claim[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ClaimEvent {
  id: string;
  at: string;
  actor: { id: string; name: string };
  fromStatus: ClaimStatus | null;
  toStatus: ClaimStatus;
  note: string;
}

export interface ClaimInput {
  title: string;
  description: string;
  category: ClaimCategory;
  amountCents: number;
  expenseDate: string;
}
