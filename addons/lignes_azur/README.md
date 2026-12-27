# Lignes d'Azur (Nice Cote d'Azur)

Module autonome sans cle API compatible `#cornelius/addons` (`v0.5.0`) :
- Index complet du reseau (`stops-index.json` : 1 710 arrets et 128 lignes bus/tram issus du GTFS officiel `transport.data.gouv.fr`).
- Recherche d'arret dans l'administration par **nom** (insensible aux accents) ou par **coordonnees GPS** `lat,lon` (ex. `43.722,7.113`) pour trouver les 15 arrets les plus proches tries par distance.
- Selection dynamique de la ligne parmi celles qui desservent l'arret choisi.
- Prochains passages en **temps reel** via le flux officiel GTFS-RT de `data.gouv.fr` (`trip-updates`), avec repli horaire theorique embarque pour Vence L'Ara (`vence-schedule.json`).
- **Verification hebdomadaire automatique des horaires** (requete `HEAD` de 0 octet sur le GTFS officiel `chouette.enroute.mobi`, verification `ETag` / `Last-Modified`) + outil `check_schedule` a la demande.
- **Alertes retards en affichage permanent** : remonte tout retard reel >= 5 min (`departureDelay >= 300 s`) dans la carte et en ligne `Info trafic` dans l'affichage permanent (`ambient.present`).
- Note transparence : Lignes d'Azur ne publie actuellement pas de flux GTFS-RT `service-alerts` public sur `transport.data.gouv.fr` (son endpoint `/rla/gtfs/alerts` renvoie les `trip-updates` avec `alerts: 0`, et `lignesdazur.com/se-deplacer/info-trafic` est derriere Cloudflare `403`). Les incidents sont donc deduits des retards temps reel `departureDelay`.
