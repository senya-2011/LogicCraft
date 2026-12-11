import { expect, test } from '@playwright/test';
import { boot, clickPart, menu, openExample, probeText } from './helpers';

test.describe('LogicCraft web app', () => {
  test.beforeEach(async ({ page }) => {
    await boot(page);
  });

  test('boots without page errors and shows the original menus', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await expect(page.locator('.menu-title')).toHaveText([/File/, /Edit/, /View/, /Schematic|Sche.matic/, /Simulation/, /Code/, /Window/, /Help/]);
    await expect(page.locator('svg.canvas')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('opens an example and simulates a switch without running', async ({ page }) => {
    await openExample(page);
    await expect(page.locator('[data-part-id="pSum"]')).toBeVisible();
    await expect(page.locator('[data-part-id="pCout"]')).toBeVisible();
    expect(await probeText(page, 'pSum')).toBe('0');
    expect(await probeText(page, 'pCout')).toBe('1');

    await clickPart(page, 'swA');
    await expect.poll(() => probeText(page, 'pSum')).toBe('1');
    await expect.poll(() => probeText(page, 'pCout')).toBe('0');
  });

  test('runs, pauses and resets the simulation from the menu', async ({ page }) => {
    await openExample(page);
    await menu(page, 'Simulation', 'Run');
    await expect.poll(() => page.evaluate(() => document.querySelector('.status')?.textContent ?? '')).not.toContain('Paused');
    await menu(page, 'Simulation', 'Run'); // Pause / Stop
    await menu(page, 'Simulation', 'Reset Simulation');
    await expect(page.locator('[data-part-id="pSum"]')).toBeVisible();
  });

  test('toggles the timing window and the interface language', async ({ page }) => {
    await expect(page.locator('.timing-panel')).toBeVisible();
    await menu(page, 'View', 'Timing Window');
    await expect(page.locator('.timing-panel')).toHaveCount(0);
    await menu(page, 'View', 'Timing Window');
    await expect(page.locator('.timing-panel')).toBeVisible();

    await menu(page, 'Help', 'Русский');
    await expect(page.locator('.menu-title').first()).toContainText('Файл');
    await menu(page, 'Справка', 'English');
    await expect(page.locator('.menu-title').first()).toContainText('File');
  });

  test('exports the schematic as a .cct download', async ({ page }) => {
    await openExample(page);
    const downloadPromise = page.waitForEvent('download');
    await menu(page, 'File', 'Export LogicWorks');
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.cct$/i);
    const stream = await download.createReadStream();
    let size = 0;
    for await (const chunk of stream) size += chunk.length;
    expect(size).toBeGreaterThan(1000);
  });
});
