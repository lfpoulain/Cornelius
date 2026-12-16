import { expect, test } from '@playwright/test';
import { login, origin } from './env';

test('Brise et Sillage se sélectionnent et restent après rechargement', async ({ page }) => {
  await login(page, '/admin#voice');
  await page.getByRole('button', { name: 'Modèle de conversation', exact: true }).click();
  const select = page.locator('#speech-voice');
  const initial = await select.inputValue();
  try {
    await expect(select.locator('option[value="cedar"]')).toHaveText('Cedar (par défaut)');
    for (const voice of ['brise', 'sillage']) {
      await expect(
        select.locator(`optgroup[label="Conseillées pour le français"] option[value="${voice}"]`),
      ).toHaveCount(1);
      const saved = page.waitForResponse(
        (response) => response.url().endsWith('/api/admin/voice') && response.status() === 200,
      );
      await select.selectOption(voice);
      await saved;
      await page.reload();
      await expect(select).toHaveValue(voice);
    }
  } finally {
    await page.request.patch('/api/admin/voice', { headers: { origin }, data: { voice: initial } });
  }
});
