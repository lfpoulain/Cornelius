import { expect, test } from '@playwright/test';
import { addMember, login, openMember, origin, screenshots } from './env';

test('foyer et profils se choisissent au clavier et restent lisibles sur petit écran', async ({
  page,
}) => {
  await login(page, '/admin#personality');
  const home = page.getByRole('radio', { name: 'Tout le foyer', exact: true });
  await expect(home).toBeChecked();
  const scope = page.getByRole('group', { name: 'Personnaliser pour', exact: true });
  const ids: string[] = [];
  const longName = 'Alexandre'.repeat(8);
  try {
    if ((await scope.getByRole('radio').count()) === 1) {
      await expect(
        page.getByRole('link', { name: 'Ajouter une personne au foyer' }),
      ).toHaveAttribute('href', '#profiles');
    }
    for (const name of ['Clémence', 'Louis', 'Dominique']) {
      const created = await page.request.post('/api/admin/profiles', {
        headers: { origin },
        data: { name },
      });
      expect(created.ok()).toBe(true);
      ids.push((await created.json()).id);
    }
    const first = scope.getByRole('radio', { name: 'Clémence', exact: true });
    await expect(first).toBeVisible();
    await expect(page.getByLabel('Style du foyer', { exact: true })).toBeVisible();
    await page.screenshot({ path: screenshots + '/personality-foyer.png', fullPage: true });
    await home.focus();
    await page.keyboard.press('ArrowRight');
    await expect(scope.getByRole('radio').nth(1)).toBeChecked();
    await first.check();
    await expect(page.getByLabel('Style de Clémence')).toBeVisible();
    await expect(page.getByLabel('Repères de Clémence')).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Style du foyer' })).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp('#personality/personne-' + ids[0] + '$'));
    await page.screenshot({ path: screenshots + '/personality-profil.png', fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: screenshots + '/personality-profil-390.png', fullPage: true });
    const created = await page.request.post('/api/admin/profiles', {
      headers: { origin },
      data: { name: longName },
    });
    expect(created.ok()).toBe(true);
    ids.push((await created.json()).id);
    await scope.getByRole('radio', { name: longName }).check();
    await expect(page.getByLabel('Style de ' + longName)).toBeVisible();
    for (const width of [320, 390, 768, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
      expect(
        await scope
          .getByRole('radio')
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
    await expect(page.getByText(/Ce profil n’est plus disponible/)).toBeVisible();
    await expect(home).not.toBeChecked();
    await expect(page.getByRole('textbox', { name: 'Style du foyer' })).toHaveCount(0);
    await home.check();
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
  await expect(page.getByRole('radio', { name: 'Tout le foyer', exact: true })).toBeDisabled();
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

test('personnaliser le foyer et une personne, consulter les prompts et réinitialiser', async ({
  page,
}) => {
  await login(page, '/admin');
  await page.getByRole('button', { name: 'Membres du foyer', exact: true }).click();
  await addMember(page, 'Camille personnalité');
  await page
    .getByRole('link', { name: 'Personnaliser Cornelius pour le foyer', exact: true })
    .click();
  const household = page.getByLabel('Style du foyer', { exact: true });
  // Barre commune d’enregistrement : absente tant que rien n’a changé.
  const bar = page.getByRole('region', { name: /: modifications non enregistrées$/ });
  const save = bar.getByRole('button', { name: 'Enregistrer', exact: true });
  const cancel = bar.getByRole('button', { name: 'Annuler', exact: true });
  await expect(bar).toHaveCount(0);
  await expect(page.getByRole('radio', { name: 'Tout le foyer' })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'Camille personnalité' })).not.toBeChecked();
  await expect(page.getByText('À jour.', { exact: true })).toHaveCount(0);
  await household.fill('Sois chaleureux et malicieux.');
  await expect(
    page.getByRole('region', { name: 'Style du foyer : modifications non enregistrées' }),
  ).toContainText('1 modification non enregistrée');
  await expect(page.getByRole('radio', { name: 'Tout le foyer', exact: true })).toBeDisabled();
  await expect(page.getByRole('radio', { name: 'Camille personnalité' })).toBeDisabled();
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
  await openMember(page, 'Camille personnalité');
  await page
    .getByRole('menuitem', {
      name: 'Personnaliser Cornelius pour Camille personnalité',
      exact: true,
    })
    .click();
  // Le style commun reste visible en lecture seule même si le profil le complète.
  await expect(page.getByRole('radio', { name: 'Camille personnalité' })).toBeChecked();
  const inherited = page.getByRole('region', { name: 'Style du foyer', exact: true });
  await expect(inherited).toContainText('Sois chaleureux et malicieux.');
  const personal = page.getByLabel('Style de Camille personnalité', { exact: true });
  await expect(personal).toHaveValue('');
  const context = page.getByLabel('Repères de Camille personnalité', {
    exact: true,
  });
  // Les deux champs restent alignés quand le style du foyer est rappelé.
  await expect(context).toBeVisible();
  const [styleBox, contextBox] = await Promise.all([personal.boundingBox(), context.boundingBox()]);
  expect(styleBox!.y).toBeCloseTo(contextBox!.y, 0);
  expect(styleBox!.height).toBeCloseTo(contextBox!.height, 0);
  // Style et repères s’enregistrent ensemble, d’un seul bouton.
  await context.fill('Mon bureau est Pivoine.');
  await personal.fill('Vouvoie-moi et réponds en une phrase.');
  await expect(page.getByRole('radio', { name: 'Tout le foyer', exact: true })).toBeDisabled();
  await save.click();
  await expect(
    page.getByText('Réglages de Camille personnalité enregistrés.', { exact: true }),
  ).toBeVisible();
  await expect(bar).toHaveCount(0);
  await expect(inherited).toContainText('Sois chaleureux et malicieux.');
  await expect(inherited.locator('textarea')).toHaveCount(0);
  const prompt = page
    .locator('details.admin-prompt')
    .filter({ has: page.locator('summary', { hasText: /^Conversation/ }) });
  await expect(prompt).toBeHidden();
  await page.getByRole('heading', { name: 'Ce que Cornelius reçoit' }).click();
  await prompt.locator('summary').click();
  await expect(prompt.locator('pre')).toContainText('Vouvoie-moi et réponds en une phrase.');
  await expect(prompt.locator('pre')).toContainText('Mon bureau est Pivoine.');
  await page.screenshot({ path: `${screenshots}/personality-desktop.png`, fullPage: true });
  await page.reload();
  await expect(context).toHaveValue('Mon bureau est Pivoine.');
  await page.getByRole('radio', { name: 'Tout le foyer', exact: true }).check();
  await expect(household).toHaveValue('Sois chaleureux et malicieux.');
  await expect(context).toHaveCount(0);
  await page.getByRole('radio', { name: 'Camille personnalité', exact: true }).check();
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
  await expect(inherited).toContainText('Sois chaleureux et malicieux.');
  await expect(context).toHaveValue('Mon bureau est Pivoine.');
  await page.getByRole('button', { name: 'Effacer les repères', exact: true }).click();
  await save.click();
  await expect(context).toHaveValue('');
  await expect(page.getByRole('radio', { name: 'Tout le foyer', exact: true })).toBeEnabled();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: `${screenshots}/personality-mobile.png`, fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test('Personnaliser : tutoiement ou vouvoiement, visage manquant et liens vers la mémoire', async ({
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
  await page.getByRole('button', { name: 'Membres du foyer', exact: true }).click();
  await openMember(page, 'Camille liens');
  await page
    .getByRole('menuitem', { name: 'Personnaliser Cornelius pour Camille liens', exact: true })
    .click();
  const style = page.getByLabel('Style de Camille liens', { exact: true });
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
  // Refuser de quitter la fiche par le lien de mise en route garde le prénom dans l’adresse.
  const profileAddress = page.url();
  expect(profileAddress).toContain('#personality/personne-' + profile.id);
  const confirm = page.waitForEvent('dialog');
  const leaving = page.getByRole('link', { name: /Voir la mise en route/ }).click();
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

  // Le serveur de test n’a pas de caméra : aucun visage n’est mémorisé.
  await expect(page.getByText(/^Aucun visage mémorisé pour Camille liens/)).toBeVisible();
  await expect(page.getByText(/Une voix reconnue au mot d’appel/)).toBeVisible();
  await expect(page.getByLabel('Repères de Camille liens', { exact: true })).not.toBeFocused();
  await page.getByRole('link', { name: 'Voir ce que Cornelius a retenu', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Mémoire' })).toBeVisible();
  await expect(page.getByLabel('Souvenirs de', { exact: true })).toHaveValue(profile.id);
  await page.getByRole('link', { name: 'Écrire un fait permanent', exact: true }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Personnaliser Cornelius' }),
  ).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Camille liens', exact: true })).toBeChecked();
  await expect(page.getByLabel('Repères de Camille liens', { exact: true })).toBeFocused();
  await page
    .getByRole('link', { name: 'Mémoriser le visage de Camille liens', exact: true })
    .click();
  const face = page.getByRole('dialog', { name: 'Visage de Camille liens' });
  await expect(face).toBeVisible();
  await expect(
    face.getByRole('button', { name: 'Mémoriser le visage de Camille liens' }),
  ).toBeVisible();
  await face.getByRole('button', { name: 'Fermer' }).click();
  await expect(page).toHaveURL(/#profiles$/);
  await openMember(page, 'Camille liens');
  await page.getByRole('menuitem', { name: 'Mémoire de Camille liens' }).click();
  await expect(page.getByLabel('Souvenirs de', { exact: true })).toHaveValue(profile.id);
  expect(errors).toEqual([]);
});
