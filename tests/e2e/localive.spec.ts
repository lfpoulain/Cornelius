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
  const provider = page.getByLabel('Fournisseur de la conversation');
  const choice = page.getByLabel('Voix de Localive', { exact: true });
  const use = page.getByRole('button', { name: 'Utiliser Localive', exact: true });
  try {
    await login(page, '/admin#assistant');
    await expect(provider).toHaveValue('openai');
    const before = await get('live-endpoint');
    const memory = await get('custom-provider');
    await provider.selectOption('localive');
    await expect(page.getByLabel('Clé OpenAI', { exact: true })).toBeHidden();
    await expect(page.getByLabel('Jeton Localive', { exact: true })).toBeHidden();
    const url = page.getByLabel('Adresse de Localive');
    await url.fill(baseUrl);
    await expect(provider).toBeDisabled();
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
    await expect(provider).toHaveValue('localive');
    await expect(page.getByLabel('Attendre la réponse avant de réécouter')).toBeVisible();
    await page.reload();
    await expect(provider).toHaveValue('localive');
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
    await provider.selectOption('openai');
    await expect(page.getByLabel('Clé OpenAI', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Utiliser OpenAI' })).toBeDisabled();
    await page.getByRole('button', { name: 'Annuler', exact: true }).click();
    await expect(provider).toHaveValue('localive');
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

test('un jeton Localive peut être ajouté puis effacé en gardant la nouvelle adresse et sans la contacter', async ({
  page,
}) => {
  let inspections = 0;
  await page.route('**/api/admin/localive', (route) => {
    if (route.request().method() === 'GET') return route.continue();
    inspections++;
    return route.fulfill({ json: { ready: true, voices: null, brain: null } });
  });
  await login(page, '/admin#assistant');
  const provider = page.getByLabel('Fournisseur de la conversation');
  await provider.selectOption('localive');
  const url = page.getByLabel('Adresse de Localive');
  await url.fill('http://localive.example:8787');
  await page.getByRole('button', { name: 'Vérifier la connexion' }).click();
  await expect(page.getByText('Localive est prêt.')).toBeVisible();
  await page.locator('summary').filter({ hasText: 'Jeton Localive' }).click();
  const field = page.getByLabel('Jeton Localive', { exact: true });
  try {
    await field.fill('test-localive-admin-token');
    await expect(page.getByRole('button', { name: 'Utiliser Localive' })).toBeDisabled();
    await field
      .locator('xpath=ancestor::form')
      .getByRole('button', { name: 'Enregistrer' })
      .click();
    await expect(page.getByText('Localive est prêt.')).toHaveCount(0);
    await expect(url).toHaveValue('http://localive.example:8787');
    await page.getByRole('button', { name: 'Effacer', exact: true }).click();
    await page.getByRole('button', { name: 'Effacer', exact: true }).click();
    await expect(field).toBeVisible();
    await expect(field).toHaveValue('');
    await expect(url).toHaveValue('http://localive.example:8787');
    expect(inspections).toBe(1);
  } finally {
    await page.request.delete('/api/admin/secrets/LOCALIVE_API_KEY', { headers: { origin } });
  }
});
