import { expect, test, type Page } from '@playwright/test';
import type {
  DevicesEvent,
  DevicesStatus,
  EnrollmentResult,
  Profile,
  StateEvent,
  VoiceRecognitionStatus,
} from '../../shared/types';
import { addMember, login, newMemberForm, openMember, origin, screenshots } from './env';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
  'base64',
);

async function createProfile(page: Page, name: string): Promise<Profile> {
  const response = await page.request.post('/api/admin/profiles', {
    headers: { origin },
    data: { name },
  });
  expect(response.status()).toBe(201);
  return (await response.json()) as Profile;
}

// Les specs partagent le même serveur : l’ouverture modifiée ici est rétablie après le test.
let previousOpening: unknown = null;
async function useCameraOpening(page: Page, trigger: 'presence' | 'voice' = 'presence') {
  const event = (await (await page.request.get('/api/state')).json()) as StateEvent;
  previousOpening = event.state.opening;
  const response = await page.request.patch('/api/admin/opening', {
    headers: { origin },
    data: { trigger, audience: 'everyone', recognizeVoice: false },
  });
  expect(response.ok()).toBe(true);
}
test.afterEach(async ({ page }) => {
  if (!previousOpening) return;
  await page.request.patch('/api/admin/opening', { headers: { origin }, data: previousOpening });
  previousOpening = null;
});

/**
 * Remplace l’état du service caméra diffusé à l’administration : le serveur de test n’a pas de
 * service de perception. Les demandes d’enregistrement sont interceptées et simulées.
 */
async function fakePerception(page: Page) {
  const perception: Partial<DevicesStatus['perception']> = {
    connected: true,
    camera: {
      devices: [{ id: 'one', label: 'Webcam intégrée' }],
      selectedId: 'one',
      changing: false,
      error: null,
    },
    enrollingProfileId: null,
    enrollmentMode: null,
    enrollmentProgress: null,
    enrollmentResult: null,
    enrolledProfileIds: [],
    faces: [],
    lookalikes: [],
  };
  const enrollments: { profileId: string; mode: string }[] = [];
  let original: DevicesEvent | null = null;
  let send = () => {};
  await page.routeWebSocket('**/events?role=admin', (route) => {
    const server = route.connectToServer();
    send = () => {
      if (!original) return;
      const event: DevicesEvent = {
        ...original,
        status: {
          ...original.status,
          perception: { ...original.status.perception, ...perception },
        },
      };
      route.send(JSON.stringify(event));
    };
    server.onMessage((message) => {
      const value = JSON.parse(String(message));
      if (value.type === 'devices') {
        original = value;
        send();
      } else route.send(message);
    });
  });
  let sequence = 0;
  const end = (outcome: EnrollmentResult['outcome'], message: string) => {
    const profileId = perception.enrollingProfileId!;
    perception.enrollmentResult = {
      id: 'enrollment-' + ++sequence,
      profileId,
      mode: perception.enrollmentMode ?? 'replace',
      outcome,
      message,
      at: Date.now(),
    };
    perception.enrollingProfileId = null;
    perception.enrollmentMode = null;
    if (outcome === 'saved' && !perception.enrolledProfileIds!.includes(profileId)) {
      perception.enrolledProfileIds = [...perception.enrolledProfileIds!, profileId];
      perception.faces = [...perception.faces!, { profileId, views: 5, enrolledAt: Date.now() }];
    }
    send();
  };
  await page.route('**/api/admin/profiles/*/enroll', async (route) => {
    const profileId = decodeURIComponent(route.request().url().split('/').at(-2)!);
    const { mode } = route.request().postDataJSON() as { mode: 'add' | 'replace' };
    enrollments.push({ profileId, mode });
    perception.enrollingProfileId = profileId;
    perception.enrollmentMode = mode;
    perception.enrollmentResult = null;
    await route.fulfill({ json: { ok: true } });
    send();
  });
  await page.route('**/api/admin/enrollment', async (route) => {
    await route.fulfill({ json: { ok: true } });
    end('cancelled', 'Enregistrement annulé.');
  });
  await page.route('**/api/admin/camera/frame', (route) =>
    route.fulfill({ contentType: 'image/png', body: PNG }),
  );
  return {
    perception,
    enrollments,
    send: () => send(),
    end,
    face(profileId: string) {
      perception.enrolledProfileIds = [...perception.enrolledProfileIds!, profileId];
      perception.faces = [...perception.faces!, { profileId, views: 5, enrolledAt: Date.now() }];
      // Publié tout de suite : sinon le visage n’apparaît qu’au prochain état diffusé par le
      // serveur, qui a pu arriver juste avant (création de la personne).
      send();
    },
  };
}

test('en veille vocale, seul un enregistrement ou un test demandé réveille la caméra depuis le foyer', async ({
  page,
}) => {
  const camera = await fakePerception(page);
  const webcam = camera.perception.camera!;
  webcam.suspended = true;
  let holds = 0;
  let frames = 0;
  let scores = 0;
  let scoresUnavailable = false;
  await page.route('**/api/admin/camera/hold', async (route) => {
    holds++;
    webcam.suspended = false;
    camera.send();
    await route.fulfill({ json: { ok: true } });
  });
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/admin/camera/frame') frames++;
  });
  await login(page);
  await useCameraOpening(page, 'voice');
  const profile = await createProfile(page, 'Lou veille');
  try {
    await page.route('**/api/admin/recognition/live', (route) => {
      scores++;
      if (scoresUnavailable) return route.fulfill({ status: 503, json: { error: 'Hors ligne' } });
      const face = {
        identity: profile.id,
        usable: true,
        issue: null,
        required: null,
        scores: [{ profileId: profile.id, score: 0.6 }],
      };
      return route.fulfill({
        json: { live: { faces: [face], threshold: 0.42, observedAt: Date.now() } },
      });
    });
    await page.getByRole('button', { name: 'Membres du foyer', exact: true }).click();
    await page.getByRole('button', { name: 'Visage de Lou veille' }).click();
    const enroll = page.getByRole('button', {
      name: 'Mémoriser le visage de Lou veille',
      exact: true,
    });
    await expect(enroll).toBeEnabled();
    expect(holds).toBe(0);
    expect(frames).toBe(0);

    await enroll.click();
    await expect(page.getByText('Enregistrement du visage de Lou veille')).toBeVisible();
    expect(holds).toBe(1);
    await expect.poll(() => frames).toBeGreaterThan(0);
    camera.end('saved', 'Visage mémorisé.');
    const link = page.getByRole('link', { name: 'Tester la reconnaissance' });
    await expect(link).toBeVisible();
    const before = frames;
    webcam.suspended = true;
    camera.send();
    await link.click();
    await expect(page).toHaveURL(/#camera\/test$/);
    const start = page.getByRole('button', { name: 'Tester en direct' });
    await expect(start).toBeInViewport();
    await expect(start).toBeEnabled();
    expect(holds).toBe(1);
    expect(scores).toBe(0);

    await start.click();
    const result = page.getByRole('meter', { name: 'Ressemblance avec Lou veille' });
    await expect(result).toBeVisible();
    await expect.poll(() => holds).toBe(2);
    expect(frames).toBe(before);
    scoresUnavailable = true;
    await expect(page.getByText(/Ressemblances indisponibles/)).toBeVisible();
    await expect(result).toHaveCount(0);
    scoresUnavailable = false;
    await expect(result).toBeVisible();
    camera.perception.connected = false;
    camera.send();
    await expect(start).toBeDisabled();
    await expect(result).toHaveCount(0);
    camera.perception.connected = true;
    camera.send();
    await expect(start).toBeEnabled();
  } finally {
    await page.request.delete('/api/admin/profiles/' + profile.id, { headers: { origin } });
  }
});

test('un visage n’est annoncé mémorisé que si le serveur l’a enregistré', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const camera = await fakePerception(page);
  await login(page);
  await useCameraOpening(page);
  const camille = await createProfile(page, 'Camille visage');
  const robin = await createProfile(page, 'Robin visage');
  camera.face(camille.id);
  await page.getByRole('button', { name: 'Membres du foyer', exact: true }).click();
  await page.getByRole('button', { name: 'Visage de Camille visage' }).click();
  const card = page.getByRole('dialog');
  const camilleFace = card;
  await expect(camilleFace.getByText(/^Visage mémorisé/)).toBeVisible();

  // « Compléter » puis Annuler : rien n’est annoncé, surtout pas « Visage … mémorisé ».
  await camilleFace.getByRole('button', { name: 'Compléter' }).click();
  await expect(card.getByText('Complément du visage de Camille visage')).toBeVisible();
  await card.getByRole('button', { name: 'Annuler l’enregistrement' }).click();
  await expect(card.getByText('Complément du visage de Camille visage')).toHaveCount(0);
  await expect(card.getByText(/mémorisé\. Vérifiez/)).toHaveCount(0);
  await expect(card.getByText(/non enregistré/)).toHaveCount(0);

  // « Refaire » qui expire : le temps écoulé est dit, l’ancien visage reste, on peut réessayer.
  await camilleFace.getByRole('button', { name: 'Refaire' }).click();
  await expect(card.getByText('Enregistrement du visage de Camille visage')).toBeVisible();
  camera.end('expired', 'Temps écoulé : recommencez seul, face à la caméra, bien éclairé.');
  await expect(card.getByText('Visage de Camille visage non enregistré')).toBeVisible();
  await expect(
    card.getByText(
      'Temps écoulé : recommencez seul, face à la caméra, bien éclairé. Le visage déjà mémorisé reste actif.',
    ),
  ).toBeVisible();
  await expect(card.getByText(/mémorisé\. Vérifiez/)).toHaveCount(0);
  await page.screenshot({ path: `${screenshots}/faces-expired.png`, fullPage: true });
  await card.getByRole('button', { name: 'Réessayer' }).click();
  expect(camera.enrollments.at(-1)).toEqual({ profileId: camille.id, mode: 'replace' });
  await expect(card.getByText('Enregistrement du visage de Camille visage')).toBeVisible();
  await expect(card.getByText('Visage de Camille visage non enregistré')).toHaveCount(0);
  camera.end('saved', 'Visage mémorisé.');
  await expect(
    card.getByText(
      'Visage de Camille visage mémorisé. Vérifiez qu’il est bien reconnu, et pas confondu avec quelqu’un d’autre.',
    ),
  ).toBeVisible();

  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Visage de Robin visage' }).click();
  // Premier enregistrement refusé : il ne disparaît plus sans un mot.
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^Mémoriser le visage de / })
    .click();
  await expect(card.getByText(/mémorisé\. Vérifiez/)).toHaveCount(0);
  camera.end(
    'rejected',
    'Visage non retenu : les vues ne montraient pas toutes la même personne. Recommencez seul, face à la caméra, bien éclairé.',
  );
  await expect(card.getByText('Visage de Robin visage non enregistré')).toBeVisible();
  await expect(card.getByText(/ne montraient pas toutes la même personne/)).toBeVisible();
  await expect(card.getByText(/reste actif/)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(
    page.locator('#profile-' + robin.id).getByRole('button', { name: 'Visage de Robin visage' }),
  ).toContainText('Ajouter');
  expect(errors).toEqual([]);
});

test('nouvelle personne : souvenirs autorisés ou non, et nom déjà pris refusé', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await login(page);
  await page.getByRole('button', { name: 'Membres du foyer', exact: true }).click();
  await newMemberForm(page);
  const memoryConsent = page.getByLabel(
    'Laisser Cornelius retenir des souvenirs pour cette personne',
  );
  await expect(memoryConsent).toBeChecked();
  await expect(page.getByText(/Ni souvenir ni service externe/)).toHaveCount(0);
  await page.getByLabel('Prénom ou nom d’affichage').fill('Élise foyer');
  await memoryConsent.uncheck();
  await page.getByRole('button', { name: 'Ajouter au foyer', exact: true }).click();
  await expect(page.getByText('Profil créé.', { exact: true })).toBeVisible();
  await page.screenshot({ path: screenshots + '/profiles-overview.png', fullPage: true });
  await newMemberForm(page);
  // Le formulaire revient à son état par défaut : souvenirs autorisés.
  await expect(memoryConsent).toBeChecked();
  const profiles = (await (await page.request.get('/api/admin/profiles')).json()) as Profile[];
  const elise = profiles.find((profile) => profile.name === 'Élise foyer')!;
  const memory = await (await page.request.get('/api/admin/memory/' + elise.id)).json();
  expect(memory.enabled).toBe(false);

  // Même nom, autre casse et sans accent : refusé avant l’envoi, avec une solution.
  await page.getByLabel('Prénom ou nom d’affichage').fill('elise FOYER');
  await expect(
    page.getByText(
      '« Élise foyer » fait déjà partie du foyer. Ajoutez une initiale pour les distinguer, par exemple « Elise FOYER B. ».',
    ),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ajouter au foyer', exact: true })).toBeDisabled();
  await page.getByLabel('Prénom ou nom d’affichage').fill('Élise foyer M.');
  await page.getByRole('button', { name: 'Ajouter au foyer', exact: true }).click();
  const row = page.locator('.profile-row').filter({ hasText: 'Élise foyer M.' });
  await expect(row).toBeVisible();
  await openMember(page, 'Élise foyer M.');
  await page.getByRole('menuitem', { name: 'Renommer Élise foyer M.', exact: true }).click();
  await row.getByLabel('Nouveau nom de Élise foyer M.').fill('ELISE foyer');
  await expect(row.getByText(/« Élise foyer » fait déjà partie du foyer/)).toBeVisible();
  // Une autre fiche ne doit pas faire perdre le brouillon de renommage.
  page.once('dialog', (dialog) => void dialog.dismiss());
  await openMember(page, 'Élise foyer');
  await page.getByRole('menuitem', { name: 'Renommer Élise foyer', exact: true }).click();
  await expect(row.getByLabel('Nouveau nom de Élise foyer M.')).toHaveValue('ELISE foyer');
  await expect(row.getByRole('button', { name: 'Enregistrer', exact: true })).toBeDisabled();
  // Le serveur refuse aussi, même sans passer par le formulaire.
  const refused = await page.request.patch('/api/admin/profiles/' + elise.id, {
    headers: { origin },
    data: { name: 'élise foyer m.' },
  });
  expect(refused.status()).toBe(409);
  expect(errors).toEqual([]);
});

test('supprimer une personne dit tout ce qui sera effacé et propose d’oublier seulement le visage', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await login(page);
  const camille = await createProfile(page, 'Camille suppression');
  const robin = await createProfile(page, 'Robin suppression');
  // Le serveur de test n’a pas de caméra : seul Camille a un visage pour l’administration.
  let faces = [camille.id];
  await page.route('**/api/admin/devices', async (route) => {
    const response = await route.fetch();
    const status = (await response.json()) as DevicesStatus;
    status.perception.enrolledProfileIds = faces;
    await route.fulfill({ response, json: status });
  });
  let forgotten: string | null = null;
  await page.route('**/api/admin/profiles/*/face', async (route) => {
    forgotten = decodeURIComponent(route.request().url().split('/').at(-2)!);
    faces = faces.filter((id) => id !== forgotten);
    await route.fulfill({ json: { ok: true } });
  });
  await page.getByRole('button', { name: 'Membres du foyer', exact: true }).click();
  const row = page.locator('.profile-row').filter({ hasText: 'Camille suppression' });
  await openMember(page, 'Camille suppression');
  await page.getByRole('menuitem', { name: 'Supprimer Camille suppression', exact: true }).click();
  await expect(
    row.getByText(
      'Supprimer définitivement Camille suppression ? Son visage, sa voix, ses souvenirs, son style et ses repères, ses sources et commandes personnelles et la connexion à son agent seront effacés, copies de sécurité comprises. Cette action ne peut pas être annulée.',
      { exact: true },
    ),
  ).toBeVisible();
  await page.screenshot({ path: `${screenshots}/profiles-delete.png`, fullPage: true });
  await row.getByRole('button', { name: 'Oublier seulement le visage', exact: true }).click();
  await expect(page.getByText('Visage oublié.', { exact: true })).toBeVisible();
  expect(forgotten).toBe(camille.id);
  await expect(row.getByRole('button', { name: /définitivement/ })).toHaveCount(0);
  await expect(row).toBeVisible();

  // Sans visage, seule la suppression complète est proposée.
  const other = page.locator('.profile-row').filter({ hasText: 'Robin suppression' });
  await openMember(page, 'Robin suppression');
  await page.getByRole('menuitem', { name: 'Supprimer Robin suppression', exact: true }).click();
  const confirm = other.getByRole('button', {
    name: 'Supprimer Robin suppression définitivement',
    exact: true,
  });
  await expect(confirm).toBeVisible();
  await expect(other.getByRole('button', { name: 'Oublier seulement le visage' })).toHaveCount(0);
  await confirm.click();
  await expect(page.getByText('Profil supprimé.', { exact: true })).toBeVisible();
  await expect(page.locator('.profile-row').filter({ hasText: 'Robin suppression' })).toHaveCount(
    0,
  );
  const remaining = (await (await page.request.get('/api/admin/profiles')).json()) as Profile[];
  expect(remaining.some((profile) => profile.id === robin.id)).toBe(false);
  expect(remaining.some((profile) => profile.id === camille.id)).toBe(true);
  expect(errors).toEqual([]);
});

test('la fiche et sa fenêtre ne lancent la caméra que sur demande', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const camera = await fakePerception(page);
  await login(page);
  await useCameraOpening(page);
  await page.getByRole('button', { name: 'Membres du foyer', exact: true }).click();
  const titles = page.locator('[data-slot="card-title"]');
  await expect(page.getByText(/reste toujours disponible/)).toHaveCount(0);

  await addMember(page, 'Noé foyer');
  await expect(titles.first()).toHaveText(/^\d+ profils? enregistrés?$/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const row = page.locator('.profile-row').filter({ hasText: 'Noé foyer' });
  const open = row.getByRole('button', { name: 'Visage de Noé foyer' });
  await open.click();
  const modal = page.getByRole('dialog', { name: 'Visage de Noé foyer' });
  await expect(modal.getByText(/Aucune photo n’est conservée/)).toBeVisible();
  expect(camera.enrollments).toHaveLength(0);
  await page.keyboard.press('Escape');
  await expect(open).toBeFocused();
  await open.click();
  const offer = modal.getByRole('button', {
    name: 'Mémoriser le visage de Noé foyer',
    exact: true,
  });
  await expect(offer).toBeVisible();
  await expect(offer).toBeInViewport();
  await page.screenshot({ path: `${screenshots}/profiles-created.png` });
  await offer.click();
  const noe = ((await (await page.request.get('/api/admin/profiles')).json()) as Profile[]).find(
    (profile) => profile.name === 'Noé foyer',
  )!;
  await expect
    .poll(() => camera.enrollments.at(-1))
    .toEqual({ profileId: noe.id, mode: 'replace' });
  const guide = page.getByText('Enregistrement du visage de Noé foyer', { exact: true });
  await expect(guide).toBeVisible();
  await expect(guide).toBeInViewport();
  await expect(offer).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(modal).toHaveCount(0);
  expect(camera.perception.enrollingProfileId).toBeNull();

  // Service caméra arrêté : le bouton est désactivé, la raison écrite juste dessous.
  camera.perception.connected = false;
  camera.send();
  const requests = camera.enrollments.length;
  await addMember(page, 'Lina foyer');
  await page.getByRole('button', { name: 'Visage de Lina foyer' }).click();
  const blocked = page.getByRole('button', {
    name: 'Mémoriser le visage de Lina foyer',
  });
  await expect(blocked).toBeDisabled();
  await expect(blocked).toHaveAccessibleDescription(/^Le service caméra est arrêté/);
  const reason = page.getByRole('dialog').getByText(/^Le service caméra est arrêté/);
  await expect(reason).toBeInViewport();
  expect(camera.enrollments).toHaveLength(requests);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: `${screenshots}/profiles-mobile.png`, fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  expect(errors).toEqual([]);
});

test('deux visages qui se ressemblent : un conseil sans score, et l’exigence à un clic', async ({
  page,
}) => {
  const camera = await fakePerception(page);
  await login(page);
  await useCameraOpening(page);
  const anna = await createProfile(page, 'Anna sosie');
  const lou = await createProfile(page, 'Lou sosie');
  try {
    camera.perception.enrolledProfileIds = [anna.id, lou.id];
    camera.perception.lookalikes = [{ profileIds: [anna.id, lou.id], similarity: 0.61 }];
    await page.getByRole('button', { name: 'Membres du foyer', exact: true }).click();
    camera.send();
    const alert = page
      .getByRole('note')
      .filter({ hasText: 'Anna sosie et Lou sosie se ressemblent pour la caméra' });
    await expect(alert).toBeVisible();
    // Le score brut ne dit rien à la personne : seul le geste à faire est donné.
    await expect(alert).not.toContainText('0,61');
    await expect(alert).toContainText('passez d’un cran vers « Stricte »');
    await alert.getByRole('button', { name: 'Régler l’exigence', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Caméra et reconnaissance');
    await expect(
      page.getByRole('heading', { level: 2, name: 'Exigence de la reconnaissance' }),
    ).toBeVisible();
  } finally {
    for (const profile of [anna, lou])
      await page.request.delete('/api/admin/profiles/' + profile.id, { headers: { origin } });
  }
});

test('le visage et la voix sont sur la même fiche et la lecture attend une action explicite', async ({
  page,
}) => {
  const voice: VoiceRecognitionStatus = {
    ready: true,
    detail: null,
    threshold: 0.45,
    margin: 0.08,
    cameraConfirms: false,
    voices: [],
    history: [],
    enrollment: null,
    result: null,
  };
  let send = () => {};
  await page.routeWebSocket('**/events?role=admin', (route) => {
    const server = route.connectToServer();
    server.onMessage((message) => {
      const event = JSON.parse(String(message)) as StateEvent | DevicesEvent;
      if (event.type === 'state') {
        event.state.wakeWord = { enabled: true, ready: true, detail: null };
        event.state.browserConnected = true;
        event.state.browserAudioReady = true;
      } else if (event.type === 'devices') {
        event.status.perception.connected = true;
        event.status.perception.voice = voice;
        send = () => route.send(JSON.stringify(event));
      }
      route.send(JSON.stringify(event));
    });
  });
  const started: string[] = [];
  await page.route('**/api/admin/profiles/*/voice', async (route) => {
    started.push(route.request().method() + ' ' + new URL(route.request().url()).pathname);
    const profileId = route.request().url().split('/').at(-2)!;
    voice.result = null;
    if (route.request().method() === 'POST') {
      voice.enrollment = {
        profileId,
        speechSeconds: 20,
        requiredSeconds: 20,
        wakes: 2,
        requiredWakes: 3,
        expiresAt: Date.now() + 30000,
      };
    } else {
      voice.voices = [];
    }
    await route.fulfill({ json: { ok: true } });
    send();
  });
  let rejectCancel = true;
  await page.route('**/api/admin/voice-enrollment', async (route) => {
    if (rejectCancel) {
      rejectCancel = false;
      await route.fulfill({ status: 409, json: { error: 'La lecture est toujours en cours.' } });
      return;
    }
    voice.enrollment = null;
    await route.fulfill({ json: { ok: true } });
    send();
  });
  await login(page, '/admin#profiles');
  await newMemberForm(page);
  await page.getByLabel('Prénom ou nom d’affichage').fill('Camille voix');
  const response = page.waitForResponse('**/api/admin/profiles');
  await page.getByRole('button', { name: 'Ajouter au foyer', exact: true }).click();
  const profile = (await (await response).json()) as Profile;
  try {
    const row = page.locator('#profile-' + profile.id);
    await expect(row.getByRole('button', { name: 'Visage de Camille voix' })).toBeVisible();
    const opener = row.getByRole('button', { name: 'Voix de Camille voix' });
    await opener.click();
    const modal = page.getByRole('dialog', { name: 'Voix de Camille voix' });
    await expect(modal).toBeVisible();
    const button = page.getByRole('button', { name: 'Mémoriser la voix de Camille voix' });
    await expect(button).toBeEnabled();
    await expect(button).toBeInViewport();
    expect(started).toEqual([]);
    await button.click();
    await expect.poll(() => started).toEqual(['POST /api/admin/profiles/' + profile.id + '/voice']);
    await expect(modal.getByText(/Dites encore « Cornelius »/)).toBeVisible();
    await expect(modal.getByRole('button', { name: /visage/ })).toHaveCount(0);
    await expect(modal.getByText(/Je m’appelle Camille voix/)).toBeVisible();
    // Une annulation refusée ne doit pas masquer une capture encore en cours.
    await page.keyboard.press('Escape');
    await expect(modal.getByRole('alert')).toHaveText('La lecture est toujours en cours.');
    await expect(modal.getByRole('progressbar')).toBeVisible();
    await modal.getByRole('button', { name: 'Annuler', exact: true }).click();
    await expect(modal.getByRole('alert')).toHaveCount(0);
    await expect(button).toBeEnabled();
    await expect(opener).toContainText('Ajouter');
    await button.click();
    await expect(
      modal.getByRole('progressbar', { name: 'Progression de la lecture' }),
    ).toBeVisible();
    voice.enrollment = null;
    voice.voices = [{ profileId: profile.id, templates: 5, enrolledAt: Date.now() }];
    voice.result = {
      profileId: profile.id,
      ok: true,
      message: 'Lecture terminée.',
      at: Date.now(),
    };
    send();
    await expect(opener).toContainText('Mémorisée');
    await expect(modal.getByText(/Lecture terminée/)).toBeVisible();
    await page.setViewportSize({ width: 360, height: 800 });
    await modal.screenshot({ path: screenshots + '/profile-voice.png' });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await modal.getByRole('button', { name: 'Oublier la voix de Camille voix' }).click();
    await page.keyboard.press('Escape');
    await expect(modal).toBeVisible();
    await expect(modal.getByRole('alertdialog')).toHaveCount(0);
    await modal.getByRole('button', { name: 'Oublier la voix de Camille voix' }).click();
    await modal.getByRole('button', { name: 'Oublier la voix', exact: true }).click();
    await expect(button).toBeEnabled();
    await expect(modal.getByText(/Lecture terminée/)).toHaveCount(0);
    expect(started.at(-1)).toBe('DELETE /api/admin/profiles/' + profile.id + '/voice');
    await modal.getByRole('button', { name: 'Fermer' }).click();
    await expect(opener).toBeFocused();
  } finally {
    await page.request.delete('/api/admin/profiles/' + profile.id, { headers: { origin } });
  }
});
