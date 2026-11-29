import { expect, test } from '@playwright/test';
import { boot, clickPart, menu, openExample } from './helpers';

test.describe('symbol editor', () => {
  test.beforeEach(async ({ page }) => {
    await boot(page);
    await openExample(page);
    await clickPart(page, 'p1'); // the AND gate
  });

  test('opens from the Schematic menu and draws a shape', async ({ page }) => {
    await menu(page, 'Schematic', 'Edit Symbol');
    await expect(page.locator('[data-testid="symbol-editor"]')).toBeVisible();
    const canvas = page.locator('[data-testid="se-canvas"]');
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();

    const count = () =>
      page.evaluate(() => document.querySelectorAll('[data-testid="se-canvas"] > *:not(defs):not(g)').length);
    const before = await count();
    await page.locator('[data-tool="line"]').click();
    await page.mouse.move(box!.x + 40, box!.y + 40);
    await page.mouse.down();
    await page.mouse.move(box!.x + 160, box!.y + 90, { steps: 4 });
    await page.mouse.up();
    expect(await count()).toBeGreaterThan(before);

    await page.locator('[data-testid="se-save"]').click();
    await expect(page.locator('[data-testid="symbol-editor"]')).toHaveCount(0);
    await expect(page.locator('.toast')).toContainText(/symbol/i);
    await expect(page.locator('[data-part-id="p1"]')).toBeVisible();
  });

  test('adds a pin, undoes it, and refuses empty names', async ({ page }) => {
    await menu(page, 'Schematic', 'Edit Symbol');
    const canvas = page.locator('[data-testid="se-canvas"]');
    const box = await canvas.boundingBox();
    await page.locator('[data-tool="pin"]').click();
    await page.mouse.click(box!.x + 60, box!.y + 200);
    await expect(page.locator('[data-testid="se-pin-props"]')).toBeVisible();
    const name = page.locator('[data-testid="se-pin-name"]');
    await expect(name).not.toHaveValue('');
    const value = await name.inputValue();
    expect(value).toMatch(/^P\d*$/);

    await name.fill(' ');
    await name.blur();
    await expect(page.locator('[data-testid="se-pin-name"]')).toHaveValue(value);

    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
    await expect(page.locator('[data-testid="se-pin-props"]')).toHaveCount(0);
  });
});
