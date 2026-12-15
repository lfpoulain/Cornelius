import { expect, test } from '@playwright/test';
import { login, origin, screenshots } from './env';

test('les filtres isolent les sources, conservent les brouillons et commandent le miroir', async ({
  page,
}) => {
  await login(page);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const headers = { origin };
  const profile = await (
    await page.request.post('/api/admin/profiles', {
      headers,
      data: { name: 'Lou filtres' },
    })
  ).json();
  const ids: string[] = [];
  const path = '/api/admin/addons/instances/';
  async function clock(label: string, profileId: string | null, enabled = true) {
    const response = await page.request.post('/api/admin/addons/instances', {
      headers,
      data: {
        addonId: 'clock',
        label,
        profileId,
        enabled,
        displayEnabled: !enabled,
        ref: null,
        config: { timeZone: 'Europe/Paris', showDate: true, showSeconds: false },
      },
    });
    expect(response.status()).toBe(201);
    ids.push((await response.json()).id);
  }
  try {
    await clock('Atelier nord', profile.id);
    await clock('Bureau sud', null);
    await clock('Cuisine est', null, false);
    await page.goto('/admin#modules');
    const panel = page.locator('#module-clock');
    const owner = page.getByLabel('Sources de', { exact: true });
    const search = page.getByLabel('Rechercher un module ou une source');
    await page.locator('#module-clock > summary').click();
    await page.getByRole('button', { name: 'Avec sources' }).click();
    await expect(page.locator('#module-web')).toBeHidden();
    await expect(panel.getByText('Cuisine est', { exact: true })).toBeVisible();
    await expect(panel.getByText('Affichage permanent', { exact: true })).toBeHidden();
    await expect(panel.getByText(/l’heure de Cuisine est/)).toBeHidden();
    await search.fill('atelier bureau');
    await expect(panel).toBeHidden();
    await search.fill('heure atelier');
    await expect(panel.getByText('Atelier nord', { exact: true })).toBeVisible();
    await expect(panel.getByText('Bureau sud', { exact: true })).toBeHidden();
    await panel.getByRole('button', { name: 'Configurer la source Atelier nord' }).click();
    const label = panel.getByLabel('Nom affiché');
    await label.fill('Brouillon');
    await owner.selectOption('household');
    await expect(panel).toBeHidden();
    await search.clear();
    await expect(panel.getByText('Bureau sud', { exact: true })).toBeVisible();
    await expect(label).toBeHidden();
    await owner.selectOption(profile.id);
    await expect(label).toHaveValue('Brouillon');
    await panel.getByRole('button', { name: 'Annuler', exact: true }).click();
    await owner.selectOption('all');
    const toggle = panel.getByRole('switch', { name: 'Affichage permanent de Atelier nord' });
    await expect(toggle).not.toBeChecked();
    await page.route(
      '**' + path + ids[0],
      (route) => route.fulfill({ status: 400, json: { error: 'Écriture refusée.' } }),
      { times: 1 },
    );
    await toggle.click();
    await expect(page.getByText(/Écriture refusée/)).toBeVisible();
    await expect(toggle).not.toBeChecked();
    const saved = page.waitForResponse(
      (response) =>
        response.url().endsWith(path + ids[0]) && response.request().method() === 'PATCH',
    );
    await toggle.click();
    expect((await saved).request().postDataJSON()).toEqual({ displayEnabled: true });
    await expect(toggle).toBeChecked();
    await page.getByRole('button', { name: 'Sur le miroir', exact: true }).click();
    await expect(panel.getByText('Cuisine est', { exact: true })).toBeHidden();
    await expect(panel.getByText('Bureau sud', { exact: true })).toBeHidden();
    await expect(toggle).toBeChecked();
    await page.screenshot({ path: `${screenshots}/admin-modules-permanent.png`, fullPage: true });
    await toggle.click();
    await expect(panel).toBeHidden();
    await page.getByRole('button', { name: 'Voir tous les modules' }).click();
    await expect(panel.getByText('Bureau sud', { exact: true })).toBeVisible();
  } finally {
    for (const id of ids) await page.request.delete(path + id, { headers });
    await page.request.delete('/api/admin/profiles/' + profile.id, { headers });
  }
});

test('les réglages communs restent accessibles si la lecture des sources échoue', async ({
  page,
}) => {
  await page.route(
    '**/api/admin/addons',
    (route) => route.fulfill({ status: 500, json: { error: 'Lecture impossible.' } }),
    { times: 1 },
  );
  await login(page, '/admin#modules');
  await expect(page.locator('#module-commands')).toBeVisible();
  await expect(page.locator('#module-clock')).toBeHidden();
  await page.getByRole('button', { name: 'Actualiser les sources' }).click();
  await expect(page.locator('#module-clock')).toBeVisible();
});

test('l’affichage du foyer sans présence est facultatif et persiste après rechargement', async ({
  page,
}) => {
  await login(page, '/admin#modules');
  const permanent = page.getByRole('button', { name: 'Sur le miroir', exact: true });
  const toggle = page.getByRole('switch', {
    name: 'Afficher le foyer même sans présence détectée',
  });
  await expect(permanent).toBeVisible();
  await expect(toggle).toHaveCount(0);
  await permanent.click();
  await expect(toggle).not.toBeChecked();
  try {
    await toggle.click();
    await expect(toggle).toBeChecked();
    await page.reload();
    await permanent.click();
    await expect(toggle).toBeChecked();
    await toggle.click();
    await expect(toggle).not.toBeChecked();
  } finally {
    await page.request.patch('/api/admin/ambient-without-presence', {
      headers: { origin },
      data: { enabled: false },
    });
  }
});
