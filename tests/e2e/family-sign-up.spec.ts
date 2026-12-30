import { test, expect } from '@playwright/test';

test.describe('Family sign-up (Phase 4)', () => {
  test('renders the family sign-up form', async ({ page }) => {
    await page.goto('/en/family/sign-up');
    await expect(page.getByLabel(/your full name/i)).toBeVisible();
    await expect(page.getByLabel(/email address/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /create my family account/i })).toBeVisible();
  });

  test('nudges a nursery visitor toward booking a demo instead of self-signing-up', async ({ page }) => {
    await page.goto('/en/family/sign-up');
    // Nurseries no longer self-serve sign up -- see docs/DECISIONS.md
    // "Close nursery self-signup, demo-only flow".
    await expect(page.getByRole('link', { name: /book a demo/i })).toBeVisible();
  });

  test('marketing home links to the family sign-up page', async ({ page }) => {
    await page.goto('/en');
    await page.getByRole('link', { name: /for families/i }).click();
    await expect(page).toHaveURL(/\/en\/family\/sign-up$/);
  });
});
