import { test, expect } from '@playwright/test';
import { login, origin } from './env';

test('l’ouverture se règle en deux questions, avec une seule écriture par cas', async ({
  page,
}) => {
  await login(page, '/admin#voice');
  const triggers = page.getByRole('group', { name: 'Ce qui l’ouvre' });
  const audiences = page.getByRole('group', { name: 'Qui peut l’ouvrir' });
  const summary = page.locator('.admin-opening-summary');
  const recognize = page.getByRole('checkbox', {
    name: 'Reconnaître la personne pendant la conversation',
  });
  const wakeCamera = page.getByRole('switch', {
    name: 'Allumer la caméra seulement quand Cornelius entend son nom',
  });
  const gaze = triggers.getByRole('radio', { name: /Le regard/ });
  const members = audiences.getByRole('radio', { name: /Les membres du foyer/ });
  const everyone = audiences.getByRole('radio', { name: /Tout le monde/ });
  const voice = triggers.getByRole('radio', { name: /« Cornelius »/ });
  try {
    await expect(gaze).toBeChecked();
    await expect(wakeCamera).toHaveCount(0);
    await expect(everyone).toBeChecked();
    await expect(recognize).toHaveCount(0);
    await members.click();
    await expect(members).toBeChecked();
    await expect(page.getByText('Ouverture enregistrée.', { exact: true })).toBeVisible();
    await page.reload();
    await expect(gaze).toBeChecked();
    await expect(members).toBeChecked();
    await expect(summary).toContainText('un membre du foyer reconnu regarde le miroir');
    // « Cornelius » réservé aux membres : la caméra veille pour savoir qui parle.
    await voice.click();
    await expect(voice).toBeChecked();
    await expect(members).toBeChecked();
    await expect(summary).toContainText('seulement si un membre du foyer est reconnu');
    await expect(summary).toContainText('Caméra en veille : allumée, pour savoir qui');
    await expect(recognize).toHaveCount(0);
    await wakeCamera.click();
    await expect(summary).toContainText('Une voix mémorisée ouvre la conversation');
    await expect(summary).toContainText('Caméra en veille : éteinte');
    await expect
      .poll(
        async () =>
          (await (await page.request.get('/api/state')).json()).state.opening.cameraOnWake,
      )
      .toBe(true);
    await page.reload();
    await expect(wakeCamera).toBeChecked();
    await wakeCamera.click();
    await expect(summary).toContainText('Caméra en veille : allumée');
    // Pour tout le monde : caméra éteinte en veille, reconnaissance facultative.
    await everyone.click();
    await expect(everyone).toBeChecked();
    await expect(summary).toContainText('sans caméra');
    await recognize.click();
    await expect(recognize).toBeChecked();
    await expect(summary).toContainText('La caméra cherche qui parle.');
    // Le choix s’affiche aussitôt : attendre qu’il soit enregistré avant de recharger.
    await expect
      .poll(async () => (await (await page.request.get('/api/state')).json()).state.opening)
      .toEqual({ trigger: 'voice', audience: 'everyone', recognizeVoice: true });
    await page.reload();
    await expect(voice).toBeChecked();
    await expect(recognize).toBeChecked();
  } finally {
    // La base est partagée par toute la série : rétablir l’ouverture par défaut.
    await page.request.patch('/api/admin/opening', {
      headers: { origin },
      data: { trigger: 'gaze', audience: 'everyone', recognizeVoice: false },
    });
  }
});

test('« Quand il écoute » reste centré sur les règles de conversation', async ({ page }) => {
  await login(page, '/admin#voice');
  const settings = page.locator('.admin-settings');
  await expect(settings.locator('[data-slot="card-title"]').first()).toBeVisible();
  expect(await settings.locator('[data-slot="card-title"]').allTextContents()).toEqual([
    'Ouverture de la conversation',
    'Fin de parole',
    'Mode vie privée',
    'Accueil à l’ouverture',
  ]);
  await expect(settings.getByText('Délais de présence')).toHaveCount(0);
  await expect(settings.getByText('Micro gardé prêt')).toHaveCount(0);
});

test('deux choix d’ouverture rapprochés sont enregistrés tous les deux', async ({ page }) => {
  // Ancien défaut : le second choix, envoyé pendant l’enregistrement du premier, partageait son
  // libellé « Ouverture enregistrée. » et était ignoré alors que le message confirmait.
  let requests = 0;
  await page.route('**/api/admin/opening', async (route) => {
    const first = ++requests === 1;
    const response = await route.fetch();
    // Le serveur a appliqué le premier choix ; sa réponse tarde à revenir au navigateur.
    if (first) await new Promise((resolve) => setTimeout(resolve, 1_500));
    await route.fulfill({ response });
  });
  await login(page, '/admin#voice');
  const members = page
    .getByRole('group', { name: 'Qui peut l’ouvrir' })
    .getByRole('radio', { name: /Les membres du foyer/ });
  const voice = page
    .getByRole('group', { name: 'Ce qui l’ouvre' })
    .getByRole('radio', { name: /« Cornelius »/ });
  try {
    await members.click();
    await expect(members).toBeChecked();
    await voice.click();
    await expect
      .poll(async () => (await (await page.request.get('/api/state')).json()).state.opening)
      .toEqual({ trigger: 'voice', audience: 'members', recognizeVoice: false });
    await expect(voice).toBeChecked();
    await expect(members).toBeChecked();
  } finally {
    await page.request.patch('/api/admin/opening', {
      headers: { origin },
      data: { trigger: 'gaze', audience: 'everyone', recognizeVoice: false },
    });
  }
});

test('la délégation permet Luna normal, Luna rapide et Astra ultra rapide, avec choix conservé', async ({
  page,
}) => {
  await login(page, '/admin#assistant');
  // Le choix du modèle vit dans « Modèle de conversation », avec le fournisseur et la voix.
  await expect(
    page.getByRole('heading', { level: 1, name: 'Modèle de conversation' }),
  ).toBeVisible();
  const advanced = page.locator('summary').filter({ hasText: 'Réglages avancés' });
  await expect(page.getByLabel('Serveur Live', { exact: true })).toBeHidden();
  await advanced.click();
  const options = page.getByRole('group', { name: 'Mode de délégation', exact: true });
  // Les noms de modèles restent : c’est le choix proposé. Le reste est dit en français courant.
  await expect(options.getByText('GPT-6 Luna', { exact: true })).toHaveCount(2);
  await expect(options.getByText('GPT-6 Astra', { exact: true })).toHaveCount(1);
  await expect(options.getByText(/En cas de refus, essayez le mode Normal/)).toBeVisible();
  await expect(options.getByText('GPT-5.6 Luna', { exact: true })).toHaveCount(0);
  const card = page.locator('[data-slot="card"]').filter({ has: options });
  for (const label of ['Normal', 'Ultra rapide', 'Rapide']) {
    const choice = options.getByRole('radio', { name: new RegExp(label) });
    await choice.click();
    await expect(choice).toBeChecked();
    await expect(page.getByText('Mode de délégation enregistré.', { exact: true })).toBeVisible();
    await page.reload();
    await advanced.click();
    await expect(choice).toBeChecked();
    if (label === 'Ultra rapide') {
      await expect(card.getByText(/garde ses données en Europe/)).toBeVisible();
      await expect(card).not.toContainText(/Ultrafast|endpoints/);
    }
  }
});

test('« Micro gardé prêt » reste replié dans les réglages du micro', async ({ page }) => {
  await login(page, '/admin#voice');
  const opening = page.locator('[data-slot="card"]').filter({
    has: page.getByRole('heading', { name: 'Ouverture de la conversation' }),
  });
  const folded = page.locator('summary').filter({ hasText: 'Micro gardé prêt' });
  // Un oui ou non : un interrupteur, comme les autres réglages.
  const advanced = page.getByRole('switch', { name: 'Garder le micro prêt' });
  await expect(opening).toBeVisible();
  await expect(opening.getByRole('checkbox', { name: /micro/ })).toHaveCount(0);
  await expect(advanced).toHaveCount(0);
  await page.goto('/admin#audio');
  await expect(folded).toBeVisible();
  await expect(advanced).toBeHidden();
  try {
    await folded.click();
    await advanced.click();
    await expect(advanced).toBeChecked();
    await expect(page.getByText('Micro gardé prêt : activé.', { exact: true })).toBeVisible();
    await page.reload();
    await folded.click();
    await expect(advanced).toBeChecked();
    await advanced.click();
    await expect(advanced).not.toBeChecked();
  } finally {
    // La base est partagée par toute la série : micro gardé prêt désactivé, comme au départ.
    await page.request.patch('/api/admin/advanced-audio-buffer', {
      headers: { origin },
      data: { enabled: false },
    });
  }
});

test('le son d’ouverture se choisit dans la liste des réglages audio et persiste', async ({
  page,
}) => {
  await login(page, '/admin#audio');
  const sound = page.getByRole('combobox', { name: 'Son joué à l’ouverture' });
  await expect(sound.getByRole('option')).toHaveCount(7);
  await expect(sound).toHaveValue('none');
  await expect(sound).toHaveAccessibleDescription('La conversation s’ouvre en silence.');
  await expect(page.getByRole('button', { name: /Écouter le son/ })).toHaveCount(0);
  try {
    await sound.selectOption({ label: 'Cloche' });
    await expect(sound).toHaveValue('cloche');
    await expect(page.getByText('Son « Cloche » choisi.', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Écouter le son Cloche' }).click();
    await page.reload();
    await expect(sound).toHaveValue('cloche');
    await sound.selectOption({ label: 'Aucun son' });
    await expect(page.getByText('Son d’ouverture désactivé.', { exact: true })).toBeVisible();
    expect((await (await page.request.get('/api/state')).json()).state.admissionSound).toEqual({
      enabled: false,
      sound: 'cloche',
    });
    await page.reload();
    await expect(sound).toHaveValue('none');
  } finally {
    // Retour aux réglages par défaut : la base est partagée par toute la série de tests.
    await page.request.patch('/api/admin/admission-sound', {
      headers: { origin },
      data: { enabled: false, sound: 'carillon' },
    });
  }
});
