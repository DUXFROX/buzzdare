# Buzzdare — avancement et reprise

> **Si Claude s'arrête en route :** dans la même conversation, écris « continue ».
> Dans une nouvelle conversation : « Reprends Buzzdare depuis github.com/DUXFROX/buzzdare (branche indiquée ci-dessous) et lis docs/PROGRESS.md ».

## Où on en est

**Étape 2 — parties, code à 4 chiffres, salon en direct** : en cours sur la branche `step-2-lobby` (partie de `step-1-foundation`).
La branche `main` ne contient que le modèle Expo de départ ; elle recevra les étapes 1 et 2 une fois vérifiées par l'utilisateur.

**Supabase (en ligne)** : organisation « Buzzdare », projet « Buzzdare » (réf. `snozserzutyswufdbyyo`, Irlande eu-west-1, offre gratuite),
connecté à Claude par le connecteur Supabase.
- Appliqué : migration `20261214144831_foundation` (via le connecteur), fonction `delete-account` (v1, JWT vérifié), Cron `buzzdare-purge-abandoned-signups`.
- La migration `20261214150000_games_lobby` doit être collée par l'utilisateur dans le SQL Editor (le connecteur demande une confirmation humaine que ce client annule automatiquement).
- Réglages à faire par l'utilisateur dans le tableau de bord : Authentication (Confirm email désactivé pour les tests, Site URL `buzzdare://`, Redirect URLs `buzzdare://**` + `exp://**`), Realtime → « Allow public access » désactivé.
- Clés publiques de l'app (à mettre dans `.env`, jamais de clé secrète) : `EXPO_PUBLIC_SUPABASE_URL=https://snozserzutyswufdbyyo.supabase.co`, clé publishable `sb_publishable_…` (Dashboard → Settings → API Keys).

### Étape 1 — fait
- [x] Projet Expo SDK 58 (React Native 0.88, React 19.3, Expo Router 58, TypeScript 6), dépendances installées.
- [x] Config Supabase CLI v3 : `supabase/config.jsonc` (validée avec `supabase config validate`).
- [x] Migration `supabase/migrations/20261214144831_foundation.sql` : tables `profiles` / `profile_private`, RPC, bucket `avatars`, RLS.
- [x] Tests SQL : `scripts/test-db.sh` (Postgres local + imitation de Supabase dans `supabase/tests/`) — 64 vérifications OK.
- [x] Edge Function `supabase/functions/delete-account` (vérifiée avec `deno check`, `deno lint`, test local des réponses).

- [x] App : thème, i18n (en/fr, 175 textes), client Supabase, AuthProvider, routes protégées, tous les écrans de l'étape 1.
- [x] `tsc` OK, `expo lint` OK, Jest : 28 tests OK (`src/lib/__tests__`).

- [x] Icône, icône Android adaptative + monochrome, écran de démarrage (`scripts/make-icons.py`).
- [x] Vérifications : export iOS/Android (Metro), `expo prebuild` (plugins OK), 14 captures web, 14 parcours de navigation avec faux serveur (`scripts/e2e`), contrôle « Mobile Release Check » (0 problème ; `allowBackup` désactivé).
- [x] README (anglais, installation exacte), `docs/GUIDE-FR.md`, checklist `docs/milestones/01-foundation.md`.

- [x] Relecture sécurité indépendante (aucune faille grave ; 9 points corrigés) :
  récupération de mot de passe (état bloqué, échecs masqués), réglages Expo Go réservés au dev,
  données de mineurs/inscriptions abandonnées (`check_my_age` + purge de nuit 48 h),
  sélecteur photo iOS (action lancée après fermeture de la feuille), rafraîchissement du profil
  qui ne fait plus sortir de l'app, pseudos invisibles/bidi/zalgo refusés, brouillon d'âge vidé
  en passant à la connexion, course au démarrage, quota photos (3) + suppression complète des fichiers.
  Base : 83 vérifications OK.

- [x] Test sur iPhone simulé (14/12/2026 : iPhone 17, iOS 27, Expo Go 58.0.9, Mac cloud d'Expo, faux serveur) :
  bienvenue → connexion → date de naissance → profil → accueil → réglages (langue) → déconnexion →
  mauvais mot de passe → reconnexion → suppression du compte → moins de 18 ans bloqué : **OK**.
  3 bugs trouvés et corrigés : touche « suivant » du clavier qui fermait le clavier et laissait l'écran
  écrasé (→ `react-native-keyboard-controller`), champ mot de passe 2× trop haut, message d'erreur caché
  sous le clavier (le clavier se ferme maintenant à l'envoi). Kit réutilisable : `scripts/ios-sim/`.

### Étape 1 — reste à faire
- [ ] Test de l'utilisateur sur ses téléphones → son feu vert → fusion sur `main`.
- [ ] À l'étape 7 : projet Supabase « production » séparé (redirections exactes, Apple sans `host.exp.Exponent`),
  révocation du jeton Apple à la suppression de compte, R8 (minification Android), textes légaux définitifs.

### Étape 2 — fait (branche `step-2-lobby`)
- [x] Base : `games`, `game_players`, `private.user_plans` (abonnements, remplis à l'étape 4 ; attribuable à la main pour tester), `private.game_bans`, `private.join_attempts`.
- [x] RPC : `get_my_plan`, `create_game`, `join_game`, `get_lobby`, `get_my_active_game`, `start_game`, `cancel_game`, `leave_game`, `remove_player` — toutes exigent un profil (preuve du contrôle 18+).
- [x] Règles serveur : offres (gratuit : Chill, intensité 1, 1 h, 4 participants ; Standard ; Premium), code unique parmi les parties actives, 10 mauvais codes / 15 min max, une seule partie active par joueur, 2 à 10 participants (admin compris), Couple = exactement 2 avec l'admin qui joue, joueur retiré = ne peut plus revenir dans cette partie, offre revérifiée au lancement.
- [x] Visibilité : les joueurs d'une même partie voient pseudo + photo (nouvelle fonction `private.is_profile_visible`, appliquée aux 2 règles concernées) ; le genre reste privé.
- [x] Temps réel : canal privé `game:<id>` (Broadcast depuis la base, message sans donnée → l'app recharge via `get_lobby`), règle sur `realtime.messages` ; rechargement toutes les 30 s et au retour dans l'app en secours.
- [x] Ménage horaire (Cron `buzzdare-cleanup-games`) : salon non lancé annulé après 12 h, parties terminées supprimées après 30 jours, essais de code effacés après 1 jour.
- [x] App : accueil (créer / rejoindre / revenir à sa partie), création avec options verrouillées selon l'offre, rejoindre avec code, salon (code, partage, joueurs, lancer, annuler, quitter, retirer), écran « C'est parti ! » en attendant l'étape 3. Textes en/fr (285 clés).
- [x] Vérifications : base locale 167 tests OK, Jest 39 OK, `tsc` et `expo lint` OK, parcours web avec faux serveur 28/28.

### Étape 2 — reste à faire
- [ ] Coller la migration `20261214150000_games_lobby.sql` dans Supabase + réglages ci-dessus, puis vérifier (Claude).
- [ ] Test de l'utilisateur sur 2 téléphones (`docs/milestones/02-lobby.md`) → feu vert → fusion des étapes 1 et 2 sur `main`.

### Étape 3 — prévu (le cœur du jeu)
- Planificateur (Cron / Edge Function), notifications push génériques (« You've been Buzzed! »), état des défis côté serveur, chrono de 60 s à l'ouverture, points, joker, zap, résultats.
- Il faudra une **version de dev** de l'app (plus Expo Go) pour les notifications : compte Apple Developer (iPhone) et projet Firebase (Android).

## Décisions prises (et pourquoi)

| Sujet | Choix | Raison |
|---|---|---|
| SDK | Expo SDK 58 (dernier stable, sorti le 15/10/2026) | Expo Go de l'App Store et du Play Store le supporte depuis le 22/10/2026. |
| Identifiants | `com.buzzdare.app` (iOS + Android), schéma `buzzdare://` | Définitifs une fois publiés : fixés dès maintenant. |
| Date de naissance | Vérifiée côté serveur à l'inscription, **pas stockée** | RGPD (minimisation). On garde seulement l'heure du contrôle 18+. |
| Âge refusé | Blocage local de l'appareil + suppression immédiate du compte côté serveur | Aucune donnée gardée sur un mineur. |
| Écritures en base | Uniquement via fonctions RPC `security definer` qui valident tout | « Toute la logique côté serveur » (spec). |
| Genre | Table privée `profile_private`, jamais visible des autres joueurs | Sert seulement à choisir les défis. |
| Photos | Bucket privé `avatars`, URLs signées, 2 Mo max, jpg/png/webp | Données personnelles. |
| Email | Email + mot de passe (+ code de confirmation si activé) | Donne un compte de démo aux testeurs Apple/Google. |
| Google | Connexion via le navigateur (OAuth PKCE) | Marche dans Expo Go, pas d'empreinte SHA-1 à gérer. |
| Apple | Connexion native (iOS) avec nonce | Obligatoire sur iOS si Google est proposé (règle 4.8). |
| Suppression de compte | Edge Function `delete-account` (fichiers puis compte) | Exigence Apple 5.1.1(v) + RGPD. |
| Licence | Fichier MIT du modèle Expo retiré | L'app t'appartient ; à choisir plus tard. |
| Durées longues | « Journée » = 12 h, « Week-end » = 48 h | Hypothèse, facile à changer (`private.duration_interval`). |
| Salon en direct | Broadcast privé + rechargement via RPC (pas `postgres_changes`) | Aucune donnée dans les messages ; seuls les joueurs écoutent ; recommandé par Supabase. |
| Code à 4 chiffres | Tiré au hasard (source cryptographique), 10 essais ratés / 15 min | 10 000 codes seulement : la limite empêche de deviner les parties des autres. |
| Une partie à la fois | Un joueur ne peut être que dans une partie active | Simplifie les notifications de l'étape 3. |

## Notes techniques pour reprendre
- Tests iPhone : `scripts/ios-sim/README.md`. Les « simulateurs cloud » Expo ne sont pas encore ouverts sur le compte
  `duxfrot` (liste d'attente) : on passe par un bac à sable macOS EAS (budget `01a27251-4fa2-7dcf-b15d-75e92ecf6821`,
  33 min utilisées sur 60 le 14/12/2026 ; 3 builds non utilisés).
- À vérifier dans un vrai build iOS : le bouton Apple en français (dans Expo Go il reste en anglais, Expo Go n'est pas traduit).
- Le bac à sable de Claude ne joint pas `api.expo.dev` : installer avec `EXPO_OFFLINE=1 npx expo install <paquet>`.
- Supabase CLI v3 (nov. 2026) : `db push --remote` pour la base en ligne, `functions deploy` vise le projet lié et demande confirmation.
- Les nouveaux projets Supabase gratuits ne peuvent plus modifier les modèles d'email sans SMTP perso (depuis le 03/06/2026).
- Le serveur d'email par défaut de Supabase n'écrit qu'aux membres de l'équipe du projet (2 emails/heure).
