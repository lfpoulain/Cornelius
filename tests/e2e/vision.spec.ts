import { expect, test, type WebSocketRoute } from '@playwright/test';
import type {
  DevicesStatus,
  ModelDownload,
  VisionDevice,
  VisionMode,
  VisionModel,
} from '../../shared/types';
import { login, screenshots } from './env';

const download = (state: ModelDownload['state'], extra: Partial<ModelDownload> = {}) => ({
  state,
  file: null,
  completed: 0,
  files: 9,
  received: 0,
  total: null,
  error: null,
  ...extra,
});

test('vision : un modèle unique, installation confirmée, reprise et activation', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  // État d’installation simulé : aucun téléchargement réel pendant les tests.
  const fake: {
    modelId: VisionModel;
    device: VisionDevice;
    mode: VisionMode;
    downloads: Record<VisionModel, ModelDownload>;
  } = {
    modelId: '2b',
    device: 'auto',
    mode: 'scene',
    downloads: { '2b': download('missing') },
  };
  let socket: WebSocketRoute | undefined;
  let last: { status: DevicesStatus } | null = null;
  let deferred = false;
  const patch = (status: DevicesStatus) => {
    const vision = status.perception.vision;
    Object.assign(vision, { modelId: fake.modelId, device: fake.device, mode: fake.mode });
    vision.downloads = fake.downloads;
    vision.enabled = fake.mode !== 'off' && fake.downloads['2b'].state === 'ready';
    vision.deferred = deferred;
    vision.detail = deferred ? 'La vision se chargera à la fin de la conversation.' : null;
  };
  const publish = () => {
    if (!last) return;
    patch(last.status);
    socket?.send(JSON.stringify(last));
  };
  await page.routeWebSocket('**/events?role=admin', (route) => {
    socket = route;
    const server = route.connectToServer();
    server.onMessage((message) => {
      const value = JSON.parse(String(message));
      if (value.type !== 'devices') return route.send(message);
      last = value;
      patch(value.status);
      route.send(JSON.stringify(value));
    });
  });
  const models: VisionModel[] = [];
  const devices: VisionDevice[] = [];
  const modes: VisionMode[] = [];
  await page.route('**/api/admin/vision/model', async (route) => {
    const { model } = route.request().postDataJSON() as { model: VisionModel };
    models.push(model);
    fake.modelId = model;
    fake.downloads[model] = download('downloading', {
      file: 'decoder.onnx_data',
      completed: 2,
      received: 750_000,
      total: 1_000_000,
    });
    await route.fulfill({ json: { ok: true } });
    publish();
  });
  await page.route('**/api/admin/vision/device', async (route) => {
    const { device } = route.request().postDataJSON() as { device: VisionDevice };
    devices.push(device);
    fake.device = device;
    if (device === 'cpu') fake.downloads['2b'] = download('missing');
    await route.fulfill({ json: { ok: true } });
    publish();
  });
  await page.route('**/api/admin/vision', async (route) => {
    const { mode } = route.request().postDataJSON() as { mode: VisionMode };
    modes.push(mode);
    fake.mode = mode;
    await route.fulfill({ json: { ok: true } });
    publish();
  });

  await login(page, '/admin');
  await page.getByRole('button', { name: 'Modules', exact: true }).click();
  const module = page.locator('#module-vision');
  await module.locator(':scope > summary').click();
  await expect(module.locator(':scope > summary')).toContainText('Décrire la scène');
  await expect(module.locator(':scope > summary')).toContainText('À installer');
  // Les détails techniques restent repliés.
  await expect(module.locator(':scope > summary')).not.toContainText('LFM');
  await expect(
    module.getByText(/Luna|GPT-Live|ONNX|VRAM|worker|perception/i).filter({ visible: true }),
  ).toHaveCount(0);
  const when = module.getByLabel('Quand regarder');
  await expect(when).toBeHidden();
  await expect(module.getByRole('radio')).toHaveCount(0);
  const install = module.getByRole('button', { name: 'Installer la vision…', exact: true });
  const confirm = module.getByRole('group', { name: 'Installer la vision sur cet ordinateur ?' });
  await install.click();
  await expect(confirm).toContainText('LFM3-VL-2B');
  await expect(confirm).toContainText('1,7 Go à 3,9 Go');
  await confirm.getByRole('button', { name: 'Annuler' }).click();
  await expect(confirm).toBeHidden();
  expect(models).toEqual([]);
  await install.click();
  await confirm.getByRole('button', { name: 'Installer', exact: true }).click();
  await expect.poll(() => models).toEqual(['2b']);
  const progress = module.getByRole('progressbar', { name: 'Installation de la vision en cours…' });
  await expect(progress).toHaveAttribute('aria-valuenow', '75');
  await expect(module.getByText('Fichier 3 sur 9', { exact: true })).toBeVisible();
  await module.getByText('Détails techniques', { exact: true }).click();
  await expect(module.getByLabel('Calcul')).toBeDisabled();

  fake.downloads['2b'] = download('failed', {
    completed: 2,
    error: 'urllib.error.URLError: <urlopen error [Errno -3] Temporary failure in name resolution>',
  });
  publish();
  const failure = module.getByRole('alert').filter({ hasText: 'L’installation a échoué' });
  await expect(failure).toBeVisible();
  await expect(failure.getByText(/Temporary failure/)).toBeHidden();
  await failure.getByRole('button', { name: 'Voir les détails', exact: true }).click();
  await expect(failure.getByText(/Temporary failure/)).toBeVisible();
  await failure.getByRole('button', { name: 'Réessayer', exact: true }).click();
  await expect.poll(() => models).toEqual(['2b', '2b']);
  fake.downloads['2b'] = download('ready', { completed: 9, variant: 'gpu' });
  publish();
  await expect(module.getByText('GPU fp16', { exact: true })).toBeVisible();
  await expect(when.locator('option[value="scene"]')).toBeEnabled();
  await when.selectOption('tool');
  await expect.poll(() => modes).toEqual(['tool']);

  // Un changement en conversation est expliqué même quand les détails sont repliés.
  await module.getByText('Détails techniques', { exact: true }).click();
  deferred = true;
  publish();
  await expect(module.locator(':scope > summary')).toContainText('En attente');
  await expect(module.getByText(/fin de la conversation/)).toBeVisible();
  deferred = false;
  publish();
  await expect(module.getByText(/fin de la conversation/)).toHaveCount(0);
  await module.getByText('Détails techniques', { exact: true }).click();

  // Le calcul est indépendant d’une installation, même quand les poids manquent.
  await module.getByLabel('Calcul').selectOption('cpu');
  await expect.poll(() => devices).toEqual(['cpu']);
  await expect(install).toBeVisible();
  await expect(when).toBeHidden();
  await install.click();
  await expect(confirm).toContainText('1,7 Go');
  await expect(confirm).not.toContainText('3,9 Go');
  expect(models).toEqual(['2b', '2b']);
  await page.screenshot({ path: `${screenshots}/vision-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.screenshot({ path: `${screenshots}/vision-mobile.png`, fullPage: true });
  expect(errors).toEqual([]);
});
