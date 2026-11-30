import type { Routes } from '@angular/router';
import { authGuard, roleGuard } from './core/guards';

/** Pages load on demand; the guards mirror (never replace) the API's own checks. */
export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'claims' },
  {
    path: 'login',
    title: 'Sign in · Expenses',
    loadComponent: () => import('./pages/login.page').then((m) => m.LoginPage),
  },
  {
    path: '',
    canActivate: [authGuard],
    children: [
      {
        path: 'claims',
        title: 'My claims · Expenses',
        data: { scope: 'mine' },
        loadComponent: () => import('./pages/claims-list.page').then((m) => m.ClaimsListPage),
      },
      {
        path: 'approvals',
        title: 'Approvals · Expenses',
        canActivate: [roleGuard('MANAGER', 'ADMIN')],
        data: { scope: 'team', initialStatus: 'SUBMITTED' },
        loadComponent: () => import('./pages/claims-list.page').then((m) => m.ClaimsListPage),
      },
      {
        path: 'all',
        title: 'All claims · Expenses',
        canActivate: [roleGuard('FINANCE', 'ADMIN')],
        data: { scope: 'all' },
        loadComponent: () => import('./pages/claims-list.page').then((m) => m.ClaimsListPage),
      },
      {
        path: 'claims/new',
        title: 'New claim · Expenses',
        loadComponent: () => import('./pages/claim-form.page').then((m) => m.ClaimFormPage),
      },
      {
        path: 'claims/:id/edit',
        title: 'Edit claim · Expenses',
        loadComponent: () => import('./pages/claim-form.page').then((m) => m.ClaimFormPage),
      },
      {
        path: 'claims/:id',
        title: 'Claim · Expenses',
        loadComponent: () => import('./pages/claim-detail.page').then((m) => m.ClaimDetailPage),
      },
    ],
  },
  { path: '**', redirectTo: 'claims' },
];
