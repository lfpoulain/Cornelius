import { expect, test } from '@playwright/test';
import { addMember, login, origin, screenshots } from './env';

test('les fiches sont accessibles au clavier, même avec un nom long sur petit écran', async ({
  page,
}) => {
  await login(page, '/admin#personality');
  await expect(page.getByRole('group', { name: 'Personnaliser pour' })).toHaveCount(0);
  const members = page.getByRole('link', { name: 'Membres du foyer', exact: true });
  await expect(members).toHaveAttribute('href', '#profiles');
  const ids: string[] = [];
  const longName = 'Alexandre'.repeat(8);
  try {
    for (const name of ['Clémence', 'Louis', 'Dominique']) {
      const created = await page.request.post('/api/admin/profiles', {
        headers: { origin },
        data: { name },
      });
      expect(created.ok()).toBe(true);
      ids.push((await created.json()).id);
    }
    await expect(page.getByLabel('Style du foyer', { exact: true })).toBeVisible();
    await page.screenshot({ path: screenshots + '/personality-foyer.png', fullPage: true });
    await members.click();
    const first = page.getByRole('button', { name: 'Style et repères de Clémence' });
    await first.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('Style de Clémence')).toBeVisible();
    await expect(
      page.getByRole('textbox', { name: 'Repères de Clémence', exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Style du foyer' })).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp('#profiles/personne-' + ids[0] + '$'));
    await page.screenshot({ path: screenshots + '/personality-profil.png', fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: screenshots + '/personality-profil-390.png', fullPage: true });
    const created = await page.request.post('/api/admin/profiles', {
      headers: { origin },
      data: { name: longName },
    });
    expect(created.ok()).toBe(true);
    ids.push((await created.json()).id);
    const other = page.getByRole('button', { name: 'Style et repères de ' + longName });
    await page.getByLabel('Style de Clémence').fill('Brouillon de Clémence');
    page.once('dialog', (dialog) => void dialog.dismiss());
    await other.click();
    await expect(page.getByLabel('Style de Clémence')).toHaveValue('Brouillon de Clémence');
    page.once('dialog', (dialog) => void dialog.accept());
    await other.click();
    await expect(page.getByLabel('Style de ' + longName)).toHaveValue('');
    await expect(first).toHaveAttribute('aria-expanded', 'false');
    for (const width of [320, 390, 768, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
      expect(
        await page
          .locator('.profile-method')
          .evaluateAll((options) =>
            options.every((option) => option.getBoundingClientRect().height >= 44),
          ),
      ).toBe(true);
    }
    // Un ancien lien vers un profil supprimé ne doit pas ouvrir le formulaire commun.
    const removed = ids.at(-1)!;
    const deleted = await page.request.delete('/api/admin/profiles/' + removed, {
      headers: { origin },
    });
    expect(deleted.ok()).toBe(true);
    ids.pop();
    await page.reload();
    await expect(page.getByText(/Cette personne ne fait plus partie du foyer/)).toBeVisible();
    await expect(page.locator('.profile-fields')).toHaveCount(0);
    await expect(page.getByRole('textbox', { name: 'Style du foyer' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Personnaliser Cornelius', exact: true }).click();
    await expect(page.getByLabel('Style du foyer', { exact: true })).toBeVisible();
  } finally {
    for (const id of ids)
      await page.request.delete('/api/admin/profiles/' + id, { headers: { origin } });
  }
});

test('modifier les deux consignes du foyer, annuler puis rétablir les textes par défaut', async ({
  page,
}) => {
  await login(page, '/admin#personality');
  const panel = page.getByRole('heading', { name: 'Ce que Cornelius reçoit' });
  await panel.click();
  const conversation = page.getByLabel('Consigne de conversation', { exact: true });
  const actions = page.getByLabel('Consigne de recherche et d’action', { exact: true });
  const defaults = [await conversation.inputValue(), await actions.inputValue()];
  const bar = page.getByRole('region', { name: /modifications non enregistrées$/ });
  const save = bar.getByRole('button', { name: 'Enregistrer', exact: true });
  await conversation.fill('Parle au présent.');
  await actions.fill('Présente deux résultats.');
  await expect(bar).toContainText('2 modifications');
  await save.click();
  await expect(bar).toHaveCount(0);
  await page.reload();
  await panel.click();
  await expect(conversation).toHaveValue('Parle au présent.');
  await expect(actions).toHaveValue('Présente deux résultats.');
  await expect(page.locator('details.admin-prompt')).toHaveCount(2);
  await expect(page.locator('details.admin-prompt').first()).toContainText('Parle au présent.');
  await conversation.fill('Modification provisoire.');
  await bar.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(conversation).toHaveValue('Parle au présent.');
  await page.getByRole('button', { name: 'Rétablir la consigne de conversation' }).click();
  await expect(actions).toHaveValue('Présente deux résultats.');
  await page.getByRole('button', { name: 'Rétablir la consigne de recherche et d’action' }).click();
  await save.click();
  await expect(bar).toHaveCount(0);
  await expect(conversation).toHaveValue(defaults[0]!);
  await expect(actions).toHaveValue(defaults[1]!);
});

test('enregistrer et réinitialiser une fiche sans exposer les consignes du foyer', async ({
  page,
}) => {
  await login(page, '/admin');
  await page.getByRole('button', { name: 'Membres du foyer', exact: true }).click();
  await addMember(page, 'Camille personnalité');
  const home = page.getByRole('button', { name: 'Personnaliser Cornelius', exact: true });
  await home.click();
  const household = page.getByLabel('Style du foyer', { exact: true });
  // Barre commune d’enregistrement : absente tant que rien n’a changé.
  const bar = page.getByRole('region', { name: /: modifications non enregistrées$/ });
  const save = bar.getByRole('button', { name: 'Enregistrer', exact: true });
  const cancel = bar.getByRole('button', { name: 'Annuler', exact: true });
  await expect(bar).toHaveCount(0);
  await expect(page.getByRole('radio')).toHaveCount(0);
  await expect(page.getByText('À jour.', { exact: true })).toHaveCount(0);
  await household.fill('Sois chaleureux et malicieux.');
  await expect(
    page.getByRole('region', { name: 'Style du foyer : modifications non enregistrées' }),
  ).toContainText('1 modification non enregistrée');
  // Garde de sortie : quitter la rubrique demande confirmation, et refuser y reste.
  const dialogs: string[] = [];
  page.once('dialog', (dialog) => {
    dialogs.push(dialog.message());
    void dialog.dismiss();
  });
  await page.getByRole('button', { name: 'Membres du foyer', exact: true }).click();
  expect(dialogs).toEqual([
    'Des modifications ne sont pas enregistrées. Quitter cette rubrique sans les enregistrer ?',
  ]);
  await expect(household).toHaveValue('Sois chaleureux et malicieux.');
  await save.click();
  await expect(page.getByText('Style du foyer enregistré.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Membres du foyer', exact: true }).click();
  const preferences = page.getByRole('button', {
    name: 'Style et repères de Camille personnalité',
    exact: true,
  });
  if ((await preferences.getAttribute('aria-expanded')) === 'false') await preferences.click();
  const personal = page.getByLabel('Style de Camille personnalité', { exact: true });
  await expect(personal).toHaveValue('');
  const context = page.getByLabel('Repères de Camille personnalité', {
    exact: true,
  });
  await expect(context).toBeVisible();
  // Style et repères s’enregistrent ensemble, d’un seul bouton.
  await context.fill('Mon bureau est Pivoine.');
  await personal.fill('Vouvoie-moi et réponds en une phrase.');
  await save.click();
  await expect(
    page.getByText('Réglages de Camille personnalité enregistrés.', { exact: true }),
  ).toBeVisible();
  await expect(bar).toHaveCount(0);
  await expect(page.getByText('Ce que Cornelius reçoit', { exact: true })).toHaveCount(0);
  await expect(page.locator('details.admin-prompt')).toHaveCount(0);
  await page.screenshot({ path: `${screenshots}/personality-desktop.png`, fullPage: true });
  await page.reload();
  await expect(context).toHaveValue('Mon bureau est Pivoine.');
  await home.click();
  await expect(household).toHaveValue('Sois chaleureux et malicieux.');
  await expect(context).toHaveCount(0);
  await page.getByRole('button', { name: 'Membres du foyer', exact: true }).click();
  if ((await preferences.getAttribute('aria-expanded')) === 'false') await preferences.click();
  await expect(personal).toHaveValue('Vouvoie-moi et réponds en une phrase.');
  await expect(context).toHaveValue('Mon bureau est Pivoine.');
  await context.fill('Brouillon contexte');
  await personal.fill('Brouillon');
  await cancel.click();
  await expect(context).toHaveValue('Mon bureau est Pivoine.');
  await expect(personal).toHaveValue('Vouvoie-moi et réponds en une phrase.');
  await page.getByRole('button', { name: 'Revenir au style du foyer', exact: true }).click();
  // La barre dit ce que l’enregistrement changera.
  await expect(bar).toContainText(
    'Camille personnalité suivra le style du foyer après enregistrement.',
  );
  await save.click();
  await expect(personal).toHaveValue('');
  await expect(page.getByRole('textbox', { name: 'Style du foyer' })).toHaveCount(0);
  await expect(context).toHaveValue('Mon bureau est Pivoine.');
  await page.getByRole('button', { name: 'Effacer les repères', exact: true }).click();
  await save.click();
  await expect(context).toHaveValue('');
  await expect(bar).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: `${screenshots}/personality-mobile.png`, fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test('les anciens favoris ouvrent la fiche avec les idées de style et les liens vers la mémoire', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await login(page, '/admin');
  const created = await page.request.post('/api/admin/profiles', {
    headers: { origin },
    data: { name: 'Camille liens' },
  });
  const profile = (await created.json()) as { id: string };
  await page.goto('/admin#personality/personne-' + profile.id);
  const style = page.getByLabel('Style de Camille liens', { exact: true });
  await page.getByText('Idées de style', { exact: true }).click();
  await page.getByRole('button', { name: 'Ajouter : Tutoie-moi.', exact: true }).click();
  await page
    .getByRole('button', {
      name: 'Ajouter : Donne d’abord la réponse courte, puis développe si je le demande.',
      exact: true,
    })
    .click();
  await expect(style).toHaveValue(
    'Tutoie-moi.\nDonne d’abord la réponse courte, puis développe si je le demande.',
  );
  // Refuser de quitter la fiche par le lien vers la mémoire garde le prénom dans l’adresse.
  const profileAddress = page.url();
  expect(profileAddress).toContain('#profiles/personne-' + profile.id);
  const confirm = page.waitForEvent('dialog');
  const memory = page.getByRole('link', { name: 'Mémoire de Camille liens' });
  const leaving = memory.click();
  await (await confirm).dismiss();
  await leaving;
  await expect(page).toHaveURL(profileAddress);
  await expect(style).toHaveValue(/^Tutoie-moi/);
  // Ajouter le vouvoiement remplace le tutoiement : jamais les deux à la fois.
  await page.getByRole('button', { name: 'Remplacer par : Vouvoie-moi.', exact: true }).click();
  await expect(style).toHaveValue(
    'Donne d’abord la réponse courte, puis développe si je le demande.\nVouvoie-moi.',
  );
  await expect(page.getByRole('button', { name: 'Déjà ajouté : Vouvoie-moi.' })).toBeDisabled();
  await expect(
    page.getByRole('button', { name: 'Remplacer par : Tutoie-moi.', exact: true }),
  ).toBeEnabled();
  await page
    .getByRole('region', { name: 'Réglages de Camille liens : modifications non enregistrées' })
    .getByRole('button', { name: 'Annuler', exact: true })
    .click();

  await expect(page.getByLabel('Repères de Camille liens', { exact: true })).not.toBeFocused();
  await memory.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Mémoire' })).toBeVisible();
  await expect(page.getByLabel('Souvenirs de', { exact: true })).toHaveValue(profile.id);
  await page.getByRole('link', { name: 'Écrire un fait permanent', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Membres du foyer' })).toBeVisible();
  await expect(page.getByLabel('Repères de Camille liens', { exact: true })).toBeFocused();
  await page.getByRole('button', { name: 'Visage de Camille liens' }).click();
  const face = page.getByRole('dialog', { name: 'Visage de Camille liens' });
  await expect(face).toBeVisible();
  await expect(
    face.getByRole('button', { name: 'Mémoriser le visage de Camille liens' }),
  ).toBeVisible();
  await face.getByRole('button', { name: 'Fermer' }).click();
  await expect(page).toHaveURL(new RegExp('#profiles/personne-' + profile.id + '/reperes$'));
  await memory.click();
  await expect(page.getByLabel('Souvenirs de', { exact: true })).toHaveValue(profile.id);
  expect(errors).toEqual([]);
});
