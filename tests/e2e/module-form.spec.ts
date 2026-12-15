import { expect, test, type Page } from '@playwright/test';
import { login, origin } from './env';
import { withModuleTokens } from './module-tokens';

async function newSource(page: Page, id: string) {
  await withModuleTokens(page);
  await login(page, '/admin#modules');
  const module = page.locator('#module-' + id);
  await page.locator('#module-' + id + ' > summary').click();
  await module.getByRole('button', { name: 'Ajouter une source' }).click();
  return module.locator('form');
}

test('météo sur mobile, seul le mode de localisation choisi est enregistré', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  const form = await newSource(page, 'weather');
  await form.getByLabel('Nom affiché').fill('Prévisions de Marseille');
  await form.getByLabel('Code INSEE').fill('75056');
  await form.getByLabel('Localiser la commune').selectOption('coordinates');
  await expect(form.getByLabel('Code INSEE')).toBeHidden();
  await form.getByLabel('Latitude').fill('43,2965');
  const add = form.getByRole('button', { name: 'Ajouter', exact: true });
  await add.click();
  const longitude = form.getByLabel('Longitude');
  await expect(longitude).toBeFocused();
  await expect(longitude).toHaveAccessibleDescription(/Renseignez la longitude/);
  await longitude.fill('5.3698');
  await form.locator('summary').filter({ hasText: 'Options' }).click();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    .toBe(true);

  const created = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      response.url().endsWith('/api/admin/addons/instances'),
  );
  await add.click();
  const source = await (await created).json();
  try {
    expect(source.config).toEqual({ insee: null, lat: 43.2965, lon: 5.3698, days: 3 });
    await page
      .getByRole('button', { name: 'Configurer la source Prévisions de Marseille', exact: true })
      .click();
    await expect(form.getByLabel('Localiser la commune')).toHaveValue('coordinates');
    await expect(form.getByLabel('Latitude')).toHaveValue('43,2965');
  } finally {
    if (source.id)
      await page.request.delete('/api/admin/addons/instances/' + source.id, {
        headers: { origin },
      });
  }
});

test('un module ne propose que les entités cochées et attend un choix explicite pour chaque ligne', async ({
  page,
}) => {
  let selected = ['sensor.salon'];
  await page.route('**/api/admin/home-assistant', async (route) => {
    const response = await route.fetch();
    const view = await response.json();
    await route.fulfill({
      response,
      json: {
        ...view,
        enabled: true,
        selected,
        entities: [
          { id: 'sensor.salon', name: 'Salon', unit: '°C' },
          { id: 'sensor.prive', name: 'Privé', unit: 'W' },
        ],
      },
    });
  });
  await page.route('**/api/admin/addons', async (route) => {
    const response = await route.fetch();
    const catalog = await response.json();
    const module = catalog.definitions.find((item: { id: string }) => item.id === 'formulaire');
    const entity = { type: 'string', format: 'home-assistant-entity', title: 'Capteur' };
    module.configSchema = {
      properties: {
        principal: entity,
        autres: {
          type: 'array',
          title: 'Autres capteurs',
          items: { type: 'object', properties: { entite: entity } },
        },
        note: { type: 'string', title: 'Note' },
      },
    };
    module.configDefaults = {
      principal: 'sensor.salon',
      autres: [{ entite: 'sensor.prive' }],
      note: 'sensor.prive',
    };
    await route.fulfill({ response, json: catalog });
  });
  await login(page, '/admin#modules');
  const panel = page.locator('#module-formulaire');
  await panel.locator('summary').first().click();
  const add = panel.getByRole('button', { name: 'Ajouter une source' });
  await add.click();
  const form = panel.locator('form');
  const inputs = form.getByRole('combobox', { name: 'Capteur', exact: true });
  await expect(inputs).toHaveCount(2);
  await expect(inputs.first().locator('option')).toHaveText([
    'Choisir…',
    'Salon (°C) · sensor.salon',
  ]);
  await expect(inputs.first()).toHaveValue('');
  await expect(inputs.last()).toHaveValue('');
  await inputs.first().selectOption('sensor.salon');
  await form
    .getByRole('group', { name: 'Autres capteurs' })
    .getByRole('button', { name: 'Ajouter' })
    .click();
  await expect(inputs).toHaveCount(3);
  await expect(inputs.last()).toHaveValue('');
  await expect(form.locator('option[value="sensor.prive"]')).toHaveCount(0);
  await form.getByRole('button', { name: 'Annuler', exact: true }).click();
  selected = [];
  await add.click();
  await expect(form.getByText(/Cochez les appareils à partager/)).toBeVisible();
  await expect(inputs.first().locator('option')).toHaveText(['Choisir…']);
});

test('un jeton commun suffit et la saisie propre à une source reste facultative', async ({
  page,
}) => {
  await page.route('**/api/admin/addons', async (route) => {
    const response = await route.fetch();
    const catalog = await response.json();
    for (const definition of catalog.definitions) {
      if (definition.id !== 'clock') continue;
      definition.secrets = [
        {
          name: 'token',
          env: 'CLOCK_TEST_KEY',
          label: 'un jeton horloge',
          configured: true,
          perSource: true,
        },
      ];
    }
    await route.fulfill({ response, json: catalog });
  });
  await login(page, '/admin#modules');
  await page.locator('#module-clock > summary').click();
  const panel = page.locator('#module-clock');
  await panel.getByRole('button', { name: 'Ajouter une source' }).click();
  const form = panel.locator('form');
  const field = form.locator('input[type="password"]');
  await expect(field).toHaveCount(0);
  await form.getByLabel('Nom affiché').fill('Bureau');
  await expect(form.getByRole('button', { name: 'Ajouter', exact: true })).toBeEnabled();
  const individual = form.getByRole('button', {
    name: 'Jeton horloge pour cette source uniquement',
  });
  await individual.click();
  await field.fill('valeur avec espace');
  await expect(field).toHaveAccessibleDescription(/ni espace/);
  await expect(form.getByRole('button', { name: 'Ajouter', exact: true })).toBeDisabled();
  await field.fill('test-only-per-source');
  await expect(form.getByRole('button', { name: 'Ajouter', exact: true })).toBeEnabled();
  await form.getByRole('button', { name: 'Annuler', exact: true }).first().click();
  await expect(field).toHaveCount(0);
  await individual.click();
  await expect(field).toHaveValue('');
});

test('une nouvelle recherche ne laisse pas enregistrer un ancien arrêt par erreur', async ({
  page,
}) => {
  await page.route('**/api/admin/addons/transit/search', (route) =>
    route.fulfill({ json: { results: [{ id: 'gare', label: 'Gare centrale' }] } }),
  );
  const form = await newSource(page, 'transit');
  await form.getByLabel('Nom affiché').fill('Bus du quartier');
  const stop = form.getByLabel('Arrêt', { exact: true });
  const result = form.getByRole('button', { name: 'Gare centrale' });
  const add = form.getByRole('button', { name: 'Ajouter', exact: true });
  await stop.fill('Gare');
  await stop.press('Enter');
  await expect(result).toBeVisible();
  await stop.fill('Église');
  await expect(result).toHaveCount(0);
  await stop.fill('Gare');
  await stop.press('Enter');
  await result.click();
  await expect(add).toBeEnabled();
  await stop.fill('Église');
  await expect(add).toBeDisabled();
  await expect(add).toHaveAccessibleDescription(/effacez votre recherche/);
  await stop.clear();
  await expect(add).toBeEnabled();
});

test('renommer une horloge et changer son affichage conservent le dernier relevé', async ({
  page,
}) => {
  await login(page);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const response = await page.request.post('/api/admin/addons/instances', {
    headers: { origin },
    data: {
      addonId: 'clock',
      profileId: null,
      ref: 'heure-reference',
      label: 'Horloge du bureau',
      config: { timeZone: 'Europe/Paris', showDate: true, showSeconds: false },
    },
  });
  expect(response.status()).toBe(201);
  const source = await response.json();
  const path = '/api/admin/addons/instances/' + source.id;
  try {
    const reading = await page.request.post(path + '/test', { headers: { origin }, data: {} });
    const { snapshot } = await reading.json();
    expect(snapshot?.snapshotId).toBeTruthy();
    await page.getByRole('button', { name: 'Modules', exact: true }).click();
    await page.locator('#module-clock > summary').click();
    await page
      .getByRole('button', { name: 'Configurer la source Horloge du bureau', exact: true })
      .click();
    const form = page.locator('#module-clock form');
    await form.getByLabel('Nom affiché').fill('Horloge de Paris');
    await form.getByRole('switch', { name: 'Afficher en permanence sur le miroir' }).click();
    const saved = page.waitForResponse(
      (result) => result.url().endsWith(path) && result.request().method() === 'PATCH',
    );
    await form.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    const patch = await saved;
    expect(patch.request().postDataJSON()).toEqual({
      label: 'Horloge de Paris',
      displayEnabled: true,
    });
    expect((await patch.json()).snapshot?.snapshotId).toBe(snapshot.snapshotId);
  } finally {
    await page.request.delete(path, { headers: { origin } });
  }
});
