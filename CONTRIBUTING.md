# Contribuer à Cornelius

Merci de vouloir améliorer Cornelius. Cette page résume comment proposer un changement et ce qu’il faut vérifier avant de l’envoyer. Le détail (environnement, organisation du dépôt, architecture, tests) est dans [docs/developpement/](docs/developpement/README.md). Consultez [les commandes du dépôt](scripts/README.md) pour l’installation et la [préparation de la V1](docs/developpement/preparation-v1.md) pour les vérifications de livraison.

## Proposer un changement

1. Pour un défaut ou une idée, ouvrez d’abord un ticket qui décrit le comportement observé, le comportement attendu et, si possible, un extrait du journal (rubrique **Journal** de l’administration, bouton **Exporter le journal filtré**). Relisez l’export avant de le joindre : il peut contenir des détails techniques de votre installation.
2. Créez une branche à partir de la branche principale, avec un changement par branche.
3. Écrivez ou adaptez les tests qui couvrent le changement.
4. Ouvrez une demande de fusion qui explique le but, ce qui change pour l’utilisateur et comment vous l’avez vérifié (y compris sur le matériel, si le changement touche la caméra, le micro ou la voix).

Ne joignez jamais `.env`, le dossier `data/`, une base SQLite, une clé ou un jeton.

## Avant d’envoyer

Après avoir [préparé l’environnement](docs/developpement/README.md#environnement), installez une fois Chromium avec `npx playwright install chromium`. Le [workflow de vérification](.github/workflows/check.yml) exécute les contrôles suivants sous Ubuntu pour les demandes de fusion et les envois sur `main` ou `beta`.

```sh
npm run format:check
npm test
npm run build
npm run test:e2e
.venv/bin/python -m unittest discover -s tests/python -p "test_*.py" -v
shellcheck -x scripts/*.sh tests/scripts-linux.sh
```

`npm run format` corrige le formatage. Si vous touchez aux scripts PowerShell, exécutez aussi `npm test` sous Windows. Les tests spécifiques à Windows sont ignorés sous Ubuntu. La tâche `windows-scripts` exécute les tests des scripts et du catalogue sur Windows. Voir [Tests et recette](docs/developpement/tests-et-recette.md) pour les commandes Windows et la recette manuelle. Le générateur du mot d’appel est un projet séparé, [wakeword-generator](https://github.com/lfpoulain/wakeword-generator), qui reçoit ses propres contributions.

## Conventions

- TypeScript strict ; aucun avertissement de `npm run check`.
- Textes en français (interface, messages, documentation), phrases courtes, sans tiret long.
- Outils vocaux nommés `<module>__<outil>`.
- Migrations SQLite ajoutées à la fin de la liste de `server/storage.ts`, jamais modifiées une fois publiées, et rejouables.
- Gardez les clés et jetons hors du client et des journaux. Les secrets saisis dans l’administration (`SecretStore`) passent avant l’environnement. Une suppression peut donc réactiver une valeur de `.env`.
- Pour une fonction personnelle, vérifiez [les droits du profil](docs/developpement/architecture.md#identité-et-droits) côté serveur. Un prénom affiché peut encore attendre la confirmation du visage.
- Répertoriez tout nouveau script dans [le guide des commandes](scripts/README.md). Conservez les commandes documentées et ajoutez des tests dans `tests/scripts.test.ts` si leur comportement change.
- Un nouveau module s’écrit dans [cornelius-modules](https://github.com/lfpoulain/cornelius-modules), à partir de son gabarit : voir [Créer un module](https://github.com/lfpoulain/cornelius-modules/blob/main/docs/creer-un-module.md). Toute évolution du contrat des modules met à jour [la référence](docs/modules/reference.md) dans le même changement.
- Si vous changez un libellé de l’interface, une valeur par défaut ou une commande, mettez à jour la documentation qui la cite et ajoutez une ligne à `CHANGELOG.md`.

## Licence des contributions

Cornelius est sous [PolyForm Noncommercial License 1.0.0](LICENSE) : partage et modification permis avec citation, usage commercial interdit. En proposant un changement, vous confirmez en être l’auteur ou avoir le droit de le proposer, et vous acceptez qu’il soit distribué sous cette licence. Vous autorisez aussi les auteurs de Cornelius à le distribuer sous d’autres conditions, notamment dans une licence commerciale accordée par écrit. Après un ajout ou une mise à jour de dépendance npm, lancez `npm run notices` pour tenir [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) à jour (un test le vérifie) ; une nouvelle ressource de tiers copiée dans le dépôt (police, image, code) y gagne une ligne avec sa notice.

## Voir aussi

- [Développer Cornelius](docs/developpement/README.md)
- [Architecture](docs/developpement/architecture.md)
- [Feuille de route](docs/developpement/feuille-de-route.md)
- [Documentation](docs/README.md)
