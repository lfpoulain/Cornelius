# Quelle commande lancer ?

Lancez les commandes depuis la racine du dépôt. Pour une première installation, suivez le guide [Windows](../docs/installation/windows.md), [Linux](../docs/installation/linux.md) ou [Raspberry Pi](../docs/installation/raspberry-pi.md). Avec [Home Assistant](../docs/installation/home-assistant.md), passez par le gestionnaire d’applications.

## Installer pour dire « Cornelius »

Après les prérequis, lancez la commande de votre système.

**[Windows, dans PowerShell](install-windows.ps1)**

```powershell
powershell -ExecutionPolicy Bypass -File scripts\install-windows.ps1 -Wake
```

**[Linux avec démarrage automatique](install-linux.sh)**

```sh
scripts/install-linux.sh --system-deps --wake --systemd
```

Pour ouvrir la conversation au regard, retirez `-Wake` ou `--wake`. Pour reconnaître **qui** dit « Cornelius », remplacez cette option par `-Voice` ou `--voice` seul.

L’installation conserve le mode d’ouverture. Sur une installation neuve, c’est **Le regard**. Si vous avez installé le mot d’appel, ouvrez **Quand il écoute → Ouverture de la conversation**, choisissez **« Cornelius »** et vérifiez que le mot est prêt.

Si le téléchargement des fichiers openWakeWord échoue, relancez la commande sans option de voix ni de mot d’appel pour terminer l’installation au regard avec une caméra. Réessayez ensuite avec l’option voulue, puis redémarrez Cornelius.

## Utiliser le miroir

| Besoin | Linux sans systemd | Windows, dans PowerShell |
|---|---|---|
| Démarrer | [`scripts/start.sh`](start.sh) | [`powershell -ExecutionPolicy Bypass -File scripts\start.ps1`](start.ps1) |
| Arrêter | [`scripts/stop.sh`](stop.sh) | [`powershell -ExecutionPolicy Bypass -File scripts\stop.ps1`](stop.ps1) |
| Redémarrer après modification de `.env` | [`scripts/restart.sh`](restart.sh) | [`powershell -ExecutionPolicy Bypass -File scripts\restart.ps1`](restart.ps1) |
| Consulter la mise à jour disponible | [`scripts/update.sh --check`](update.sh) | [`powershell -ExecutionPolicy Bypass -File scripts\update.ps1 -Check`](update.ps1) |

Après le démarrage, ouvrez [l’administration](http://127.0.0.1:3000/admin) sur cet ordinateur, puis suivez le [premier démarrage](../docs/installation/premier-demarrage.md). La commande [`npm run password`](admin-password.ts) change le mot de passe depuis le terminal.

**Sur Linux avec systemd**, utilisez les [commandes des services](../docs/installation/linux.md#services-systemd) pour démarrer, arrêter ou redémarrer. Les scripts `start.sh` et `restart.sh` lanceraient une seconde instance.

**Pour appliquer une mise à jour**, utilisez l’administration ou relancez la commande de vérification sans `--check` ou `-Check`. La branche `main` suit les versions publiées `vX.Y.Z`. La branche `beta` suit sa branche distante. Les scripts refusent les modifications locales de fichiers suivis. Les journaux du lancement et des mises à jour depuis l’administration se trouvent dans `data/run/logs/`.

## Choisir les options d’installation

| Besoin | Linux | Windows |
|---|---|---|
| Détecter la parole et reconnaître les visages | Inclus | Inclus |
| Ouvrir la conversation en disant « Cornelius » | `--wake` | `-Wake` |
| Reconnaître **qui** dit « Cornelius » | `--voice` inclut `--wake` | `-Voice` inclut `-Wake` |
| Installer la vision locale 450M | Incluse hors petites machines | `-Vision` |
| Installer les paquets sans télécharger les modèles | `--no-models` | `-NoModels` |
| Voir les autres options | `--help` | `-Help` |

Ces options concernent la perception sur cet ordinateur. Le [fournisseur de la conversation](../docs/fonctionnalites/fournisseur-vocal.md) et la voix de réponse se choisissent dans l’administration.
