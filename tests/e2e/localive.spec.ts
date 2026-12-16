import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';
import { login, origin, screenshots } from './env';

test('Localive se choisit directement, sans clé, avec ses voix et sans remplacer OpenAI', async ({
  page,
}) => {
  const calls: string[] = [];
  let refuse = true;
  const server = createServer((request, response) => {
    calls.push(request.url + (request.headers.authorization ? ' authenticated' : ''));
    response.setHeader('content-type', 'application/json');
    if (request.url === '/v1/models') {
      if (refuse) response.writeHead(401);
      response.end(JSON.stringify({ data: [{ id: 'gpt-live-1', owned_by: 'localive' }] }));
    } else if (request.url === '/health') {
      response.end(
        JSON.stringify({
          ready: true,
          voices: { male: 'Lucien', female: 'Ninon', default: 'female' },
          brain: 'Realtime1',
        }),
      );
    } else {
      response.writeHead(404);
      response.end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const baseUrl = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
  const headers = { origin };
  const get = async (path: string) => (await page.request.get('/api/admin/' + path)).json();
  const provider = page.getByRole('radio', { name: 'Localive' });
  const choice = page.getByLabel('Voix de Localive', { exact: true });
  const use = page.getByRole('button', { name: 'Utiliser Localive', exact: true });
  try {
    await login(page, '/admin#assistant');
    await expect(page.getByRole('radio', { name: 'OpenAI · GPT Live' })).toBeChecked();
    const before = await get('live-endpoint');
    const memory = await get('custom-provider');
    await page.getByRole('radio', { name: 'Local / personnalisé' }).check();
    await expect(provider).toBeChecked();
    await expect(page.getByLabel('Clé OpenAI', { exact: true })).toBeHidden();
    await expect(page.getByLabel('Jeton Localive', { exact: true })).toBeHidden();
    const url = page.getByLabel('Adresse de Localive');
    await url.fill(baseUrl);
    await expect(provider).toBeDisabled();
    await expect(page.getByRole('radio', { name: 'Distant' })).toBeDisabled();
    expect(calls).toEqual([]);
    await use.click();
    await expect(page.getByText(/Accès refusé.*jeton Localive/).first()).toBeVisible();
    expect((await (await page.request.get('/api/state')).json()).state.voiceProvider).toBe(
      'openai',
    );
    refuse = false;
    await page.getByRole('button', { name: 'Vérifier la connexion' }).click();
    await expect(choice).toContainText('Ninon');
    await expect(choice).toContainText('Lucien');
    await choice.selectOption('male');
    await use.click();
    await expect(use).toHaveCount(0);
    await expect(provider).toBeChecked();
    const pause = page.getByLabel('Attendre la réponse avant de réécouter');
    await expect(pause).toBeVisible();
    await expect(pause).toHaveAccessibleDescription(/plusieurs conversations/);
    const initial = await pause.isChecked();
    // La case reflète la valeur renvoyée par le serveur après l’enregistrement.
    await pause.click();
    await expect(pause).toBeChecked({ checked: !initial });
    await page.reload();
    await expect(pause).toBeChecked({ checked: !initial });
    await pause.click();
    await expect(pause).toBeChecked({ checked: initial });
    await expect(provider).toBeChecked();
    await expect(url).toHaveValue(baseUrl + '/v1');
    await expect(choice).toHaveValue('male');
    await expect(page.getByText(/Localive est prêt/)).toBeVisible();
    await expect(page.getByText('Réglages avancés', { exact: true })).toHaveCount(0);
    expect(await get('live-endpoint')).toEqual(before);
    expect(await get('custom-provider')).toEqual(memory);
    expect(calls).toContain('/health');
    expect(calls.every((path) => path === '/health' || path === '/v1/models')).toBe(true);
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
      await page.screenshot({
        path: screenshots + '/admin-localive-' + width + '.png',
        fullPage: true,
      });
    }
    await page.getByRole('radio', { name: 'Distant' }).check();
    await expect(page.getByLabel('Clé OpenAI', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Utiliser OpenAI' })).toBeDisabled();
    await page.getByRole('button', { name: 'Annuler', exact: true }).click();
    await expect(provider).toBeChecked();
    await page.getByRole('link', { name: 'Personnaliser le style et les outils' }).click();
    const panel = page.getByRole('heading', { name: 'Ce que Cornelius reçoit' });
    await panel.click();
    const direct = page.getByLabel('Consigne pour les outils', { exact: true });
    await expect(direct).toHaveCount(0);
    const addRule = page.getByRole('button', { name: 'Ajouter une règle pour les outils' });
    await expect(addRule).toBeVisible();
    await expect(page.getByLabel('Consigne de conversation', { exact: true })).toHaveCount(0);
    await expect(page.getByLabel('Consigne de recherche et d’action')).toHaveCount(0);
    const preview = page.locator('details.admin-prompt');
    await expect(preview).toHaveCount(1);
    await expect(preview).not.toContainText('Delegation policy');
    const save = page.getByRole('button', { name: 'Enregistrer', exact: true });
    const style = page.getByLabel('Style du foyer', { exact: true });
    const oldStyle = await style.inputValue();
    const preference = 'Développe les réponses avec des exemples.';
    await style.fill(preference);
    await save.click();
    await expect(preview).toContainText(preference);
    expect((await preview.textContent())?.split(preference)).toHaveLength(2);
    await expect(preview).not.toContainText('avec chaleur et concision');
    await expect(direct).toHaveCount(0);
    await page.screenshot({ path: screenshots + '/localive-style.png', fullPage: true });
    await addRule.click();
    await expect(direct).toHaveValue('');
    await direct.fill('Pour un trajet, vérifie les perturbations.');
    await save.click();
    await expect(preview).toContainText('Pour un trajet, vérifie les perturbations.');
    await page.reload();
    await panel.click();
    await expect(direct).toHaveValue('Pour un trajet, vérifie les perturbations.');
    await page.getByRole('button', { name: 'Retirer la règle pour les outils' }).click();
    await save.click();
    await expect(preview).not.toContainText('Pour un trajet, vérifie les perturbations.');
    await expect(direct).toHaveCount(0);
    await expect(addRule).toBeVisible();
    await expect(style).toHaveValue(preference);
    await expect(preview).toContainText(preference);
    await style.fill(oldStyle);
    await save.click();
    await expect(preview).not.toContainText(preference);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
  } finally {
    server.closeAllConnections();
    server.close();
    await page.request.put('/api/admin/secrets/OPENAI_API_KEY', {
      headers,
      data: { value: 'test-only-restore-key' },
    });
    await page.request.patch('/api/admin/voice-provider', {
      headers,
      data: { provider: 'openai' },
    });
    await page.request.delete('/api/admin/secrets/OPENAI_API_KEY', { headers });
  }
});

test('le jeton Localive reste dans le brouillon et une nouvelle adresse efface sa saisie', async ({
  page,
}) => {
  const inspections: object[] = [];
  let secretWrites = 0;
  await page.route('**/api/admin/localive', (route) => {
    if (route.request().method() === 'GET') return route.continue();
    inspections.push(route.request().postDataJSON());
    if (route.request().method() === 'PUT')
      return route.fulfill({ status: 502, json: { error: 'Serveur de test indisponible.' } });
    return route.fulfill({ json: { ready: true, voices: null, brain: null } });
  });
  await page.route('**/api/admin/secrets/LOCALIVE_API_KEY', (route) => {
    secretWrites++;
    return route.fulfill({ status: 400, json: { error: 'Écriture prématurée.' } });
  });
  await login(page, '/admin#assistant');
  await page.getByRole('radio', { name: 'Local / personnalisé' }).check();
  await expect(page.getByRole('radio', { name: 'Localive' })).toBeChecked();
  const url = page.getByLabel('Adresse de Localive');
  const initialUrl = await url.inputValue();
  await url.fill('http://localive.example:8787');
  await page.getByRole('button', { name: 'Vérifier la connexion' }).click();
  await expect(page.getByText('Localive est prêt.')).toBeVisible();
  await page.locator('summary').filter({ hasText: 'Jeton Localive' }).click();
  const field = page.getByLabel('Jeton Localive', { exact: true });
  await field.fill('test-localive-admin-token');
  await expect(page.getByText('Localive est prêt.')).toHaveCount(0);
  await page.getByRole('button', { name: 'Utiliser Localive' }).click();
  await expect(page.getByText('Serveur de test indisponible.')).toBeVisible();
  await expect(field).toHaveValue('test-localive-admin-token');
  await url.fill('http://autre.example:8787');
  await expect(field).toHaveValue('');
  await page.getByRole('button', { name: 'Vérifier la connexion' }).click();
  await expect(page.getByText('Localive est prêt.')).toBeVisible();
  await field.fill('autre-jeton-de-test');
  await page.getByRole('button', { name: 'Annuler les modifications' }).click();
  await expect(field).toHaveValue('');
  await expect(url).toHaveValue(initialUrl);
  expect(secretWrites).toBe(0);
  expect(inspections).toEqual([
    { baseUrl: 'http://localive.example:8787' },
    {
      baseUrl: 'http://localive.example:8787',
      voice: expect.any(String),
      token: 'test-localive-admin-token',
    },
    { baseUrl: 'http://autre.example:8787' },
  ]);
});
