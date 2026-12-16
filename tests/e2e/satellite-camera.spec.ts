import { expect, test } from '@playwright/test';
import { WebSocket } from 'ws';
import { once } from 'node:events';
import { login, origin } from './env';

test('caméra du satellite : réglages à la demande sur un matériel compatible', async ({ page }) => {
  await login(page, '/admin');
  const headers = { origin };
  const url = '/api/admin/satellites';
  const created = await page.request.post(url, { headers, data: { name: 'Pièce caméra' } });
  expect(created.ok()).toBeTruthy();
  const issued = await created.json();
  const socket = new WebSocket(origin.replace('http:', 'ws:') + '/satellite', {
    headers: { authorization: 'Bearer ' + issued.token },
  });
  try {
    await once(socket, 'open');
    await page.getByRole('button', { name: 'Satellites audio', exact: true }).click();
    const camera = page.getByRole('switch', { name: 'Reconnaître le visage avec ce satellite' });
    const low = page.getByRole('switch', { name: 'Caméra de faible définition (48 px)' });
    await expect(page.locator('#satellite-' + issued.satellite.id + '-name')).toBeVisible();
    await expect(camera).toHaveCount(0);
    socket.send(
      JSON.stringify({ type: 'hello', protocol: 1, firmware: '0.3.0', features: ['camera'] }),
    );
    await expect(camera).toBeVisible({ timeout: 10000 });
    await expect(camera).not.toBeChecked();
    await expect(low).toHaveCount(0);
    await camera.click();
    await expect(low).not.toBeChecked();
    await expect(low).toHaveAccessibleDescription(/confondre/);
    await low.click();
    await page
      .locator('form')
      .filter({ has: camera })
      .getByRole('button', { name: 'Enregistrer', exact: true })
      .click();
    await expect(page.locator('.admin-toast')).toContainText('Satellite enregistré.');
    await page.reload();
    await expect(camera).toBeChecked();
    await expect(low).toBeChecked();
    await camera.click();
    await expect(low).toHaveCount(0);
    await page
      .locator('form')
      .filter({ has: camera })
      .getByRole('button', { name: 'Annuler', exact: true })
      .click();
    await expect(low).toBeChecked();
  } finally {
    socket.terminate();
    await page.request.delete(url + '/' + issued.satellite.id, { headers });
  }
});

test('l’association automatique ne demande pas de créer un jeton', async ({ page }) => {
  await login(page, '/admin#satellites');
  const form = page.getByLabel('Pièce du nouveau satellite');
  await expect(
    page.getByRole('heading', { name: 'Associer un satellite', exact: true }),
  ).toBeVisible();
  await expect(form).toBeHidden();
  await page.getByText('Ajouter un satellite manuellement', { exact: true }).click();
  await form.fill('Atelier manuel');
  const response = page.waitForResponse(
    (r) => r.request().method() === 'POST' && r.url().endsWith('/api/admin/satellites'),
  );
  await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
  const issued = await (await response).json();
  try {
    const token = page.getByRole('region', { name: 'Jeton du satellite Atelier manuel' });
    await expect(token).toBeVisible();
    await token.getByRole('button', { name: 'C’est noté' }).click();
    await expect(token).toHaveCount(0);
  } finally {
    await page.request.delete('/api/admin/satellites/' + issued.satellite.id, {
      headers: { origin },
    });
  }
});
