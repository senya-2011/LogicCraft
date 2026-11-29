import { expect, type Page } from '@playwright/test';

/** Clear saved state, force English and wait until the splash screen is gone. */
export async function boot(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem('lc.lang', 'en');
  });
  await page.goto('/');
  await page.waitForFunction(() => !document.getElementById('splash'), undefined, { timeout: 30_000 });
  await expect(page.locator('.menu-title').first()).toBeVisible();
}

export async function menu(page: Page, title: string, item: string): Promise<void> {
  await page.locator('.menu-title').filter({ hasText: title }).first().click();
  const entry = page.locator('.menu-item').filter({ hasText: item }).first();
  await expect(entry).toBeVisible();
  await entry.click();
}

export async function openExample(page: Page, file = 'examples/full-adder.lcraft'): Promise<void> {
  const chooserPromise = page.waitForEvent('filechooser');
  await menu(page, 'File', 'Open');
  const chooser = await chooserPromise;
  await chooser.setFiles(file);
  await expect(page.locator('.toast')).toContainText(/Opened/i, { timeout: 15_000 });
}

export async function probeText(page: Page, partId: string): Promise<string> {
  return page.evaluate((id) => {
    const part = document.querySelector(`[data-part-id="${id}"]`);
    const texts = part ? [...part.querySelectorAll('text')].map((t) => t.textContent ?? '') : [];
    return texts.reverse().find((t) => /^[01XZ]$/.test(t)) ?? '';
  }, partId);
}

/** Click a schematic part by its centre (Canvas handles pointer events on the sheet background). */
export async function clickPart(page: Page, partId: string): Promise<void> {
  const box = await page.locator(`[data-part-id="${partId}"]`).boundingBox();
  if (!box) throw new Error(`part not found: ${partId}`);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}
