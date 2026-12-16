import { expect, test, type Page } from '@playwright/test';
import type { DevicesStatus, MirrorState, StateEvent } from '../../shared/types';
import { login, origin, screenshots } from './env';

const ready: MirrorState = {
  setup: { openaiKey: true, perception: true },
  openaiBlocked: false,
  privacyMode: false,
  advancedAudioBuffer: false,
  delegationMode: 'fast',
  opening: { trigger: 'gaze', audience: 'everyone', recognizeVoice: false },
  wakeWord: { enabled: false, ready: false, detail: null },
  browserConnected: true,
  browserAudioReady: true,
  session: {
    phase: 'idle',
    reason: null,
    mode: 3,
    interactionId: null,
    profileEpoch: 0,
    contextVersion: 0,
    startedAt: null,
    readyAt: null,
    manualStop: false,
    microphoneEnabled: false,
  },
  presence: {
    state: 'absent',
    health: 'ok',
    peopleCount: 0,
    people: [],
    engagementId: null,
    observedAt: Date.now(),
  },
  activeProfile: null,
  selection: 'household',
  profiles: [],
  cards: [],
  ambientDisplays: [],
  voice: { phase: 'idle', startedAt: 0, endsAt: null },
  diagnostic: null,
};

function devices(selectedId: string | null): DevicesStatus {
  return {
    apiConfigured: true,
    perceptionConfigured: true,
    defaultPassword: false,
    enrolledFaces: 0,
    perception: {
      connected: true,
      camera: {
        devices: [{ id: 'cam', label: 'Caméra du salon' }],
        selectedId,
        changing: false,
        error: null,
      },
      recognitionThreshold: 0.42,
      engagement: { poseTolerance: 0.3, minFaceRatio: 0.14 },
      enrollingProfileId: null,
      enrolledProfileIds: [],
      diagnostic: null,
      vision: {
        mode: 'off',
        modelId: '2b',
        enabled: false,
        device: 'auto',
        model: 'unknown',
        provider: null,
        detail: null,
        lastDescription: null,
        lastAt: null,
        lastTrigger: null,
        pending: 0,
        appends: 0,
        lastRequestAt: null,
        lastLatencyMs: null,
        history: [],
      },
    },
  };
}

/** Le navigateur reçoit un état simulé ; le serveur de test n’est pas modifié. */
async function simulate(page: Page, status: DevicesStatus, state: MirrorState = ready) {
  const snapshot: StateEvent = {
    schemaVersion: 1,
    type: 'state',
    bootId: 'getting-started-fixture',
    sequence: 1,
    sentAt: Date.now(),
    interactionId: null,
    profileEpoch: 0,
    contextVersion: 0,
    state,
  };
  await page.routeWebSocket('**/events?role=admin', (route) => {
    route.send(JSON.stringify(snapshot));
    route.send(JSON.stringify({ schemaVersion: 1, type: 'devices', status }));
  });
  await page.route('**/api/state', (route) => route.fulfill({ json: snapshot }));
}

test('sans clé vocale, la mise en route laisse le choix du fournisseur', async ({ page }) => {
  await login(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Mise en route' })).toBeVisible();
  await expect(page).toHaveURL(/#start$/);
  await expect(page).toHaveTitle('Mise en route · Administration Cornelius');
  const steps = page.getByRole('list', { name: 'Étapes de la mise en route' });
  const key = steps.getByRole('listitem').filter({ hasText: 'Fournisseur vocal' });
  // L’état est écrit en toutes lettres, pas seulement par une couleur.
  await expect(key).toContainText('À faire');
  await expect(steps.getByText('Clé OpenAI', { exact: true })).toHaveCount(0);
  await expect(key).toContainText('Modèle de conversation');
  await expect(key.getByRole('button', { name: 'Choisir le fournisseur' })).toBeVisible();
  // La mise en route ne porte que les étapes : les clés et les accès ont leur rubrique.
  await expect(page.locator('.admin-settings [data-slot="card-title"]')).toHaveCount(1);
  await expect(page.getByText('Tout est prêt', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Conversation' })).toHaveCount(0);
  await expect(page.getByRole('progressbar', { name: 'Mise en route' })).toBeVisible();
  await expect(steps.locator('[data-status="done"], [data-status="optional"]')).toHaveCount(0);
  await expect(page.getByText(/Une seule suffit pour parler/)).toHaveCount(1);
  await expect(page.getByText('OPENAI_API_KEY', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /ouvrir le miroir/i })).toHaveCount(1);
  await expect(
    steps
      .getByRole('listitem')
      .filter({ hasText: 'Miroir ouvert' })
      .getByRole('button', { name: 'Activer et ouvrir le miroir', exact: true }),
  ).toBeVisible();
  await page.screenshot({ path: `${screenshots}/admin-getting-started.png`, fullPage: true });
  // Sur téléphone, la liste des étapes commence dans le premier écran.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(steps.getByRole('listitem').first()).toBeInViewport();
  expect((await steps.boundingBox())!.y).toBeLessThan(844);
});

test('l’accès aux services IA bloqué s’autorise depuis son étape', async ({ page }) => {
  await login(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Mise en route' })).toBeVisible();
  const blocked = await page.request.post('/api/admin/openai', {
    headers: { origin },
    data: { blocked: true },
  });
  expect(blocked.ok()).toBe(true);
  try {
    const step = page
      .getByRole('list', { name: 'Étapes de la mise en route' })
      .getByRole('listitem')
      .filter({ hasText: 'Accès aux services IA' });
    await step.getByRole('button', { name: 'Autoriser les services IA', exact: true }).click();
    await expect(step).toHaveCount(0);
    await page.getByRole('button', { name: 'Voir toutes les étapes et options' }).click();
    await expect(step).toContainText('Fait');
    await expect
      .poll(async () => (await (await page.request.get('/api/state')).json()).state.openaiBlocked)
      .toBe(false);
  } finally {
    // La base est partagée par toute la série : OpenAI autorisé, comme au départ.
    await page.request.post('/api/admin/openai', { headers: { origin }, data: { blocked: false } });
  }
});

test('une rubrique donnée dans l’adresse garde la priorité', async ({ page }) => {
  await login(page, '/admin#camera');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Caméra et reconnaissance' }),
  ).toBeVisible();
  await expect(page).toHaveURL(/#camera$/);
});

test('une étape à faire mène à la bonne rubrique', async ({ page }) => {
  await simulate(page, devices(null));
  await login(page);
  const camera = page
    .getByRole('list', { name: 'Étapes de la mise en route' })
    .getByRole('listitem')
    .filter({ hasText: 'Caméra choisie' });
  await expect(camera).toContainText('Choisissez la caméra du miroir.');
  await camera.getByRole('button', { name: 'Choisir la caméra' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Caméra et reconnaissance' }),
  ).toBeVisible();
});

test('la voix et sa clé se configurent dès la première étape', async ({ page }) => {
  await login(page);
  const steps = page.getByRole('list', { name: 'Étapes de la mise en route' });
  await steps
    .getByRole('listitem')
    .filter({ hasText: 'Fournisseur vocal' })
    .getByRole('button', { name: 'Choisir le fournisseur' })
    .click();
  await expect(page).toHaveURL(/#assistant$/);
  await expect(page.getByLabel('Fournisseur de la conversation')).toHaveValue('openai');
  await expect(page.getByLabel('Clé OpenAI', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Extraction des souvenirs' })).toHaveCount(0);
});

test('la mise en route mène au mot de passe dans Accès et sécurité', async ({ page }) => {
  await simulate(page, { ...devices('cam'), defaultPassword: true });
  await login(page);
  const steps = page.getByRole('list', { name: 'Étapes de la mise en route' });
  await expect(steps).toContainText('Système → Accès et sécurité');
  await steps.getByRole('button', { name: 'Changer le mot de passe' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Accès et sécurité' })).toBeVisible();
  await expect(page).toHaveURL(/#access$/);
  const titles = page.locator('.admin-settings [data-slot="card-title"]');
  await expect(titles.first()).toHaveText('Mot de passe administrateur');
  await page.goBack();
  await expect(page).toHaveURL(/#start$/);
  await expect(steps).toBeVisible();
});

test('quand tout est prêt, l’arrivée reste « Quand il écoute »', async ({ page }) => {
  await simulate(page, devices('cam'));
  await login(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Quand il écoute' })).toBeVisible();
  await expect(page).toHaveURL(/#voice$/);
  await page
    .getByRole('navigation', { name: 'Sections d’administration' })
    .getByRole('button', { name: 'Mise en route', exact: true })
    .click();
  await expect(page.getByText('Tout est prêt', { exact: true })).toBeVisible();
});

test('un mot d’appel fonctionnel ne demande pas l’empreinte vocale facultative', async ({
  page,
}) => {
  const local = devices(null);
  local.perception.voice = {
    ready: false,
    detail: 'Reconnaissance non installée. Option --voice.',
    threshold: 0.45,
    margin: 0.08,
    cameraConfirms: false,
    voices: [],
    enrollment: null,
    result: null,
    history: [],
  };
  const state: MirrorState = {
    ...ready,
    session: { ...ready.session, mode: 4 },
    opening: { trigger: 'voice', audience: 'everyone', recognizeVoice: false },
    wakeWord: { ready: true, enabled: true, detail: null },
  };
  await simulate(page, local, state);
  await login(page, '/admin#start');
  await expect(page.getByText('Tout est prêt', { exact: true })).toBeVisible();
  await expect(page.getByText(/Aucune empreinte vocale à enregistrer/)).toBeVisible();
  await page.getByRole('button', { name: 'Quand il écoute', exact: true }).click();
  await expect(page.getByText(/Reconnaître qui parle est facultatif/)).toBeVisible();
  await page.getByRole('link', { name: 'Reconnaissance de la voix', exact: true }).click();
  const link = page.getByRole('heading', { name: 'Reconnaissance de la voix', exact: true });
  await expect(link).toBeVisible();
  await expect(page.getByText(/Option --voice/)).toBeHidden();
  await link.click();
  await expect(page.getByText(/Option --voice/)).toBeVisible();
  await expect(page.getByLabel('Écart avec le second')).toBeHidden();
});

test('la mémorisation de la voix attend le mot d’appel et le micro', async ({ page }) => {
  const local = devices('cam');
  local.perception.voice = {
    ready: true,
    detail: null,
    threshold: 0.45,
    margin: 0.08,
    cameraConfirms: false,
    voices: [],
    enrollment: null,
    result: null,
    history: [],
  };
  const state = { ...ready, profiles: [{ id: 'p1', name: 'Camille', createdAt: 1 }] };
  await simulate(page, local, state);
  await login(page, '/admin#profiles');
  await page.getByRole('heading', { name: 'Reconnaissance de la voix', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Mémoriser la voix de Camille' })).toBeDisabled();
  await expect(page.getByText(/pour que le micro écoute le mot/)).toBeVisible();
  await expect(page.getByLabel('Écart avec le second')).toBeHidden();
  await page.locator('#voice-enrollment summary').click();
  await expect(page.getByLabel('Écart avec le second')).toBeVisible();
});
