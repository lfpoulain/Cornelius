import { expect, test, type WebSocketRoute } from '@playwright/test';
import type { Opening } from '../../shared/opening';
import { DEFAULT_SCREENSAVER } from '../../shared/screensaver';
import type { StateEvent } from '../../shared/types';
import { login } from './env';

test('la veille conserve ses réglages et propose le mouvement seulement si la caméra veille', async ({
  page,
}) => {
  const snapshot = (await (await page.request.get('/api/state')).json()) as StateEvent;
  const screensaver = {
    ...DEFAULT_SCREENSAVER,
    imageCount: 0,
    revision: 'test',
    wake: 'opening' as const,
    durationMs: 2000,
  };
  const opening: Opening = {
    trigger: 'voice',
    audience: 'everyone',
    recognizeVoice: false,
    cameraOnWake: false,
  };
  Object.assign(snapshot.state, { screensaver, opening });
  let live: WebSocketRoute;
  const publish = () => {
    snapshot.sequence++;
    snapshot.sentAt = Date.now();
    live.send(JSON.stringify(snapshot));
  };
  await page.routeWebSocket('**/events?role=admin', (route) => {
    live = route;
    publish();
  });
  await page.route('**/api/state', (route) => route.fulfill({ json: snapshot }));
  await page.route('**/api/admin/screensaver', (route) => {
    if (route.request().method() !== 'PATCH') return route.continue();
    Object.assign(screensaver, route.request().postDataJSON());
    publish();
    return route.fulfill({ json: snapshot });
  });
  await login(page, '/admin#screensaver');
  const enabled = page.getByRole('switch', { name: 'Afficher des images au repos' });
  const effects = page.locator('summary').filter({ hasText: 'Affichage et transitions' });
  const wake = page.getByRole('radio', { name: 'Selon le réveil de Cornelius' });
  await expect(enabled).not.toBeChecked();
  await expect(effects).toHaveCount(0);
  await expect(page.getByRole('radio', { name: 'Album Google Photos' })).toBeVisible();
  await enabled.click();
  await expect(page.getByText(/^La caméra est éteinte en veille/)).toBeVisible();
  await expect(wake).toHaveCount(0);
  await expect(page.getByText('Durée de l’effet', { exact: true })).toBeHidden();
  await effects.click();
  await expect(page.getByText('Durée de l’effet', { exact: true })).toBeVisible();
  await page.getByText('Sans transition', { exact: true }).click();
  await expect.poll(() => screensaver.transition).toBe('none');
  await expect(page.getByText('Durée de l’effet', { exact: true })).toHaveCount(0);
  expect(screensaver).toMatchObject({ enabled: true, wake: 'opening', durationMs: 2000 });

  opening.recognizeVoice = true;
  publish();
  await expect(wake).toBeChecked();
  await expect(page.getByRole('link', { name: 'Quand il écoute' })).toHaveAttribute(
    'href',
    '#voice',
  );
  opening.cameraOnWake = true;
  publish();
  await expect(wake).toHaveCount(0);
  await expect(page.getByText(/^La caméra est éteinte en veille/)).toBeVisible();
  opening.trigger = 'presence';
  opening.cameraOnWake = false;
  publish();
  await expect(page.getByText(/^L’orbe revient dès qu’une personne passe/)).toBeVisible();
  await expect(wake).toHaveCount(0);
  opening.audience = 'members';
  publish();
  await expect(wake).toBeChecked();
});
