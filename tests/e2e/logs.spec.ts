import { text } from 'node:stream/consumers';
import { test, expect, type Page, type Route, type WebSocketRoute } from '@playwright/test';
import { login } from './env';

function traces(debugUntil: number | null) {
  const entry = {
    id: 1,
    time: new Date().toISOString(),
    level: 'info',
    source: 'local',
    event: 'Service démarré',
    details: { ok: true },
  };
  const debug = {
    ...entry,
    id: 2,
    source: 'debug',
    event: 'Demande',
    details: { message: 'Phrase privée simulée' },
  };
  return { entries: debugUntil ? [entry, debug] : [entry], diskAvailable: true, debugUntil };
}

async function exportJournal(page: Page) {
  const downloaded = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Exporter le journal filtré' }).click();
  return text(await (await downloaded).createReadStream());
}

test('le débogage complet peut démarrer et s’effacer même pendant une pause', async ({ page }) => {
  await login(page, '/admin#logs');
  await expect(page.getByText('Débogage complet', { exact: true })).toBeVisible();
  await expect(page.getByText(/avant la conversation/)).toBeVisible();
  const activate = page.getByRole('button', { name: 'Activer pour 15 min' });
  await activate.click();
  try {
    await expect(page.getByText(/Actif jusqu’à/)).toBeVisible();
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await page.getByRole('button', { name: 'Arrêter et effacer' }).click();
    await expect(activate).toBeEnabled();
    const result = await page.request.get('/api/admin/logs');
    expect(await result.json()).toMatchObject({ debugUntil: null });
  } finally {
    await page.evaluate(() =>
      fetch('/api/admin/logs/debug', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: false }),
      }).then(() => undefined),
    );
  }
});

test('les traces privées ne reviennent ni d’une ancienne lecture ni d’un export après arrêt', async ({
  page,
}) => {
  const until = Date.now() + 900_000;
  let active = true;
  let delayed: Route | undefined;
  let hold = false;
  await page.route('**/api/admin/logs', (route) => {
    if (hold) {
      delayed = route;
      return;
    }
    return route.fulfill({ json: traces(active ? until : null) });
  });
  await page.route('**/api/admin/logs/debug', async (route) => {
    expect(route.request().postDataJSON()).toEqual({ enabled: false });
    active = false;
    await route.fulfill({ json: traces(null) });
  });
  await login(page, '/admin#logs');
  const log = page.getByRole('log');
  await expect(log).toContainText('Phrase privée simulée');
  await page.getByLabel('Origine des événements du journal').selectOption('debug');
  const content = await exportJournal(page);
  expect(content).toContain('Phrase privée simulée');
  expect(content).not.toContain('Service démarré');
  hold = true;
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect.poll(() => !!delayed).toBe(true);
  await page.getByRole('button', { name: 'Arrêter et effacer' }).click();
  await expect(page.getByRole('button', { name: 'Activer pour 15 min' })).toBeEnabled();
  await delayed!.fulfill({ json: traces(until) });
  await expect(log).toContainText('Service démarré');
  await expect(log).not.toContainText('Phrase privée simulée');
  expect(await exportJournal(page)).not.toContain('Phrase privée simulée');
});

test('le journal retire les traces à échéance même en pause et sans réponse du serveur', async ({
  page,
}) => {
  let until = 0;
  await page.route('**/api/admin/logs', (route) => {
    until ||= Date.now() + 2500;
    return route.fulfill({ json: traces(until) });
  });
  await login(page, '/admin#logs');
  const log = page.getByRole('log');
  await expect(log).toContainText('Phrase privée simulée');
  await page.route('**/api/admin/logs', () => {});
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(log).not.toContainText('Phrase privée simulée');
  await expect(log).toContainText('Service démarré');
  expect(await exportJournal(page)).not.toContain('Phrase privée simulée');
});

test('le journal affiche, filtre et exporte les erreurs locales', async ({ page }) => {
  await login(page, '/admin');
  await page.getByRole('button', { name: 'Journal' }).click();
  await expect(page.getByRole('heading', { name: 'Journal détaillé', exact: true })).toBeVisible();
  await page.evaluate(async () => {
    await fetch('/api/client-logs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: 'error',
        stage: 'microphone test',
        name: 'NotAllowedError',
        message: 'Autorisation refusée',
      }),
    });
    // Adresse introuvable : notée dans le journal avec son chemin.
    await fetch('/fichier-introuvable.js');
  });
  await page.getByLabel('Problèmes seulement').check();
  await page.getByLabel('Rechercher dans le journal').fill('microphone test');
  const log = page.getByRole('log');
  await expect(log).toContainText('NotAllowedError');
  await expect(log.getByText('Erreur', { exact: true })).toBeVisible();
  await expect(log.getByText('Navigateur', { exact: true })).toBeVisible();
  // Les détails sont repliés, et se déplient à la demande.
  const details = log.locator('details');
  await expect(details.locator('pre')).toBeHidden();
  await details.getByText('Détails').click();
  await expect(details.locator('pre')).toContainText('"stage": "microphone test"');

  // Requête en échec : visible parmi les problèmes, avec l’adresse demandée.
  await page.getByLabel('Rechercher dans le journal').fill('fichier-introuvable');
  await expect(log).toContainText('GET /fichier-introuvable.js · 404');
  await expect(log.getByText('Attention', { exact: true })).toBeVisible();

  await page.getByLabel('Rechercher dans le journal').fill('microphone test');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Reprendre', exact: true })).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Exporter le journal filtré' }).click();
  expect((await download).suggestedFilename()).toBe('cornelius-journal.jsonl');
  await expect(page).toHaveURL(/#logs$/);
});

test('le journal reste affiché au retour dans la rubrique', async ({ page }) => {
  const until = Date.now() + 900_000;
  await page.route('**/api/admin/logs', (route) => route.fulfill({ json: traces(until) }));
  await login(page, '/admin#logs');
  const log = page.getByRole('log');
  await expect(log).toContainText('Phrase privée simulée');
  await page.getByRole('button', { name: 'État du système' }).click();
  // Au retour, les dernières entrées s’affichent sans attendre une nouvelle lecture.
  await page.route('**/api/admin/logs', () => {});
  await page.getByRole('button', { name: 'Journal', exact: true }).click();
  await expect(log.locator('time').first()).toBeVisible();
  await expect(log).not.toContainText('Lecture du journal');
  await expect(log).not.toContainText('Phrase privée simulée');
  expect(await exportJournal(page)).not.toContain('Phrase privée simulée');
});

test('hors connexion, le journal reste lisible et s’exporte', async ({ page }) => {
  const until = Date.now() + 900_000;
  await page.route('**/api/admin/logs', (route) => route.fulfill({ json: traces(until) }));
  let live: WebSocketRoute | undefined;
  await page.routeWebSocket('**/events?role=admin', (socket) => {
    // Première connexion relayée au serveur ; les suivantes sont refusées.
    if (live) return socket.close();
    live = socket;
    socket.connectToServer();
  });
  await login(page, '/admin#logs');
  const log = page.getByRole('log');
  await expect(log).toContainText('Phrase privée simulée');
  await live!.close();
  await expect(page.getByText('Reconnexion…', { exact: true })).toBeVisible();
  await expect(log).not.toContainText('Phrase privée simulée');
  expect(await exportJournal(page)).not.toContain('Phrase privée simulée');
  // Le journal ne modifie rien : hors connexion, sa rubrique n’est pas grisée.
  await expect(page.locator('.admin-settings')).not.toHaveAttribute('disabled');
  // Les entrées restent affichées, la recherche filtre, la pause fige la liste, les détails se
  // déplient et l’export fonctionne.
  await expect(log.locator('time').first()).toBeVisible();
  const search = page.getByLabel('Rechercher dans le journal');
  await expect(search).toBeEnabled();
  await search.fill('aucune entrée ne contient ce texte');
  await expect(log.locator('time')).toHaveCount(0);
  await search.fill('');
  await expect(log.locator('time').first()).toBeVisible();
  // Figée, la liste ne reçoit plus d’entrée nouvelle en tête pendant la lecture.
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Reprendre', exact: true })).toBeVisible();
  const details = log.locator('details').first();
  await details.locator('summary').click();
  await expect(details.locator('pre')).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Exporter le journal filtré' }).click();
  expect((await download).suggestedFilename()).toBe('cornelius-journal.jsonl');
});
