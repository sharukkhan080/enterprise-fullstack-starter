import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

const PASSWORD = 'demo-password-123';
const EMAILS = {
  erin: 'erin.employee@example.com',
  maya: 'maya.manager@example.com',
  farah: 'farah.finance@example.com',
};

/** Saves a screenshot when SCREENSHOTS is set (used for the README). */
async function snap(page: Page, name: string): Promise<void> {
  const dir = process.env['SCREENSHOTS'];
  if (dir) await page.screenshot({ path: `${dir}/${name}.png` });
}

async function signIn(page: Page, who: keyof typeof EMAILS): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Email').fill(EMAILS[who]);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'My claims' })).toBeVisible();
}

async function signOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
}

async function createClaim(page: Page, title: string, amount: string): Promise<void> {
  await page.getByRole('link', { name: 'New claim' }).click();
  await page.getByLabel('What was it for?').fill(title);
  await page.getByLabel('Category').selectOption('TRAVEL');
  await page.getByLabel('Amount (USD)').fill(amount);
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
}

async function openClaim(page: Page, title: string): Promise<void> {
  await page.getByRole('link', { name: title }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
}

test('a claim goes from employee to manager to finance', async ({ page }) => {
  const title = 'Taxi to the e2e workshop';

  await signIn(page, 'erin');
  await createClaim(page, title, '37.40');
  await expect(page.getByText('$37.40')).toBeVisible();
  const badge = page.locator('app-status-badge');
  await expect(badge).toHaveText('Draft');
  await page.getByRole('button', { name: 'Submit for approval' }).click();
  await expect(page.getByText('Sent for approval.')).toBeVisible();
  await expect(badge).toHaveText('Awaiting approval');
  // Employees cannot decide their own claims.
  await expect(page.getByRole('button', { name: 'Approve' })).toHaveCount(0);
  await signOut(page);

  await signIn(page, 'maya');
  await page.getByRole('link', { name: 'Approvals' }).click();
  await expect(page.getByRole('heading', { name: 'Team approvals' })).toBeVisible();
  // The approvals page starts filtered to claims waiting for a decision, and says so.
  await expect(page.getByLabel('Status')).toHaveValue('SUBMITTED');
  await expect(page.getByRole('link', { name: title })).toBeVisible();
  await snap(page, 'approvals');
  await openClaim(page, title);
  await page.getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByText('Approved.', { exact: true })).toBeVisible();
  await signOut(page);

  await signIn(page, 'farah');
  await page.getByRole('link', { name: 'All claims' }).click();
  await page.getByLabel('Status').selectOption('APPROVED');
  await openClaim(page, title);
  await page.getByRole('button', { name: 'Mark as paid' }).click();
  await expect(page.locator('app-status-badge')).toHaveText('Paid');

  // The history shows every step and who took it.
  const history = page.getByRole('list').filter({ hasText: 'Created' });
  await expect(history.getByRole('listitem')).toHaveText([
    /Created\s+by Erin Employee/,
    /Awaiting approval\s+by Erin Employee/,
    /Approved\s+by Maya Manager/,
    /Paid\s+by Farah Finance/,
  ]);
  await snap(page, 'claim-detail');
});

test('a manager rejects with a reason; the employee fixes and resubmits', async ({ page }) => {
  const title = 'Conference dinner e2e';

  await signIn(page, 'erin');
  await createClaim(page, title, '120');
  await page.getByRole('button', { name: 'Submit for approval' }).click();
  await expect(page.getByText('Sent for approval.')).toBeVisible();
  await signOut(page);

  await signIn(page, 'maya');
  await page.getByRole('link', { name: 'Approvals' }).click();
  await openClaim(page, title);
  await page.getByRole('button', { name: 'Reject…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Reject this claim' });
  await expect(dialog.getByRole('button', { name: 'Reject claim' })).toBeDisabled();
  await dialog.getByLabel('What should the employee fix?').fill('Split alcohol from food, please.');
  await dialog.getByRole('button', { name: 'Reject claim' }).click();
  await expect(page.getByText('Rejected.', { exact: true })).toBeVisible();
  await signOut(page);

  await signIn(page, 'erin');
  await page.getByLabel('Status').selectOption('REJECTED');
  await openClaim(page, title);
  await expect(page.getByText('Split alcohol from food, please.')).toBeVisible();
  await page.getByRole('link', { name: 'Edit' }).click();
  await page.getByLabel('Amount (USD)').fill('95.00');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('$95.00')).toBeVisible();
  await page.getByRole('button', { name: 'Submit for approval' }).click();
  await expect(page.locator('app-status-badge')).toHaveText('Awaiting approval');
});

test('the interface follows the role, and the server agrees', async ({ page }) => {
  await signIn(page, 'erin');
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByRole('link')).toHaveText(['My claims']);
  // Typing the URL is not enough: the guard redirects, and the API would refuse anyway.
  await page.goto('/approvals');
  await expect(page.getByRole('heading', { name: 'My claims' })).toBeVisible();
  const response = await page.request.get('/api/claims?scope=team');
  expect(response.status()).toBe(403);
  await expect(page.locator('tbody tr').first()).toBeVisible();
  await snap(page, 'my-claims');
});

test('form validation explains what to fix', async ({ page }) => {
  await signIn(page, 'erin');
  await page.getByRole('link', { name: 'New claim' }).click();
  await page.getByLabel('Amount (USD)').fill('12.345');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Give the claim a title of at least 3 characters.')).toBeVisible();
  await expect(page.getByText('Enter an amount like 42.50.')).toBeVisible();
  await expect(page.getByLabel('Amount (USD)')).toHaveAttribute('aria-invalid', 'true');
  await snap(page, 'new-claim');
});

test('no serious accessibility violations, and no sideways scrolling on a phone', async ({
  page,
}) => {
  const findings: string[] = [];
  const scan = async (label: string) => {
    const result = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    for (const v of result.violations) {
      if (v.impact === 'serious' || v.impact === 'critical') findings.push(`${label}: ${v.id}`);
    }
  };

  await page.goto('/login');
  await scan('login');
  await signIn(page, 'maya');
  await scan('my claims');
  await page.getByRole('link', { name: 'Approvals' }).click();
  await expect(page.getByRole('heading', { name: 'Team approvals' })).toBeVisible();
  await scan('approvals');
  await page
    .getByRole('link')
    .filter({ hasText: /./ })
    .locator('text=Online course')
    .first()
    .click();
  await expect(page.getByRole('heading', { name: 'History' })).toBeVisible();
  await scan('claim detail');
  await page.goto('/claims/new');
  await scan('new claim');
  expect(findings).toEqual([]);

  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ['/claims', '/approvals', '/claims/new']) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
  await page.goto('/approvals');
  await expect(page.locator('tbody tr').first()).toBeVisible();
  await snap(page, 'mobile-approvals');
});
