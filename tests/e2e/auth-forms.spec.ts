import { test, expect } from '@playwright/test';

test.describe('Sign-up page (nursery, closed -- see docs/DECISIONS.md "Close nursery self-signup, demo-only flow")', () => {
  test('shows the book-a-demo notice instead of an organisation form', async ({ page }) => {
    await page.goto('/en/sign-up');
    await expect(page.getByRole('heading', { name: /running a nursery or preschool/i })).toBeVisible();
    await expect(page.getByRole('link', { name: /book a demo/i })).toBeVisible();
    await expect(page.getByLabel(/organisation name/i)).toHaveCount(0);
  });

  test('links back to sign-in', async ({ page }) => {
    await page.goto('/en/sign-up');
    await page.getByRole('link', { name: /sign in instead/i }).click();
    await expect(page).toHaveURL(/\/en\/sign-in$/);
  });
});

test.describe('Sign-in form', () => {
  test('renders email and password fields', async ({ page }) => {
    await page.goto('/en/sign-in');
    await expect(page.getByLabel(/email address/i)).toBeVisible();
    await expect(page.getByLabel(/password/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /^sign in$/i })).toBeVisible();
  });

  test('renders correctly right-to-left in Arabic', async ({ page }) => {
    await page.goto('/ar/sign-in');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    // "Sign in" submit button specifically — the page also has a
    // "Continue with Google" button, so an unscoped getByRole('button')
    // matches both (strict-mode violation).
    await expect(page.getByRole('button', { name: 'تسجيل الدخول' })).toBeVisible();
  });

  test('links to family sign-up, and nudges a nursery toward booking a demo', async ({ page }) => {
    await page.goto('/en/sign-in');
    await expect(page.getByRole('link', { name: /book a demo/i })).toBeVisible();
    await page.getByRole('link', { name: 'Family account' }).click();
    await expect(page).toHaveURL(/\/en\/family\/sign-up$/);
  });
});
