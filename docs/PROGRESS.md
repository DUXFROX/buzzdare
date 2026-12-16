# Buzzdare — avancement et reprise

> **Si Claude s'arrête en route :** dans la même conversation, écris « continue ».
> Dans une nouvelle conversation : « Reprends Buzzdare depuis github.com/DUXFROX/buzzdare (branche indiquée ci-dessous) et lis docs/PROGRESS.md ».

## Où on en est

**Étapes 1 à 5 : faites, validées par l'utilisateur (14-15/12/2026) et fusionnées sur `main`.**
**Étape 6 — options Premium** (journée/week-end, pause, rôles de l'admin, Sneaky, Duel, Couple, Extreme) : **feu vert de l'utilisateur le 15/12/2026 (« passe à l'étape 7 »), fusionnée sur `main`**.
**Étape 7 — sécurité, finitions, préparation des stores** : **feu vert de l'utilisateur le 15/12/2026, fusionnée sur `main`**. Les 7 étapes du plan sont terminées. Suite : la publication (voir « Étape 7 — reste à faire »). Migration installée en ligne par l'utilisateur (`buzzdare-etape-6.sql` collé le 15/12/2026 ; vérifié : historique `20261215020000`, contrôle des textes, déclencheur des duels, droits, horloge).

Comment l'utilisateur lance l'app (Windows) : `docs/GUIDE-FR.md` section 6 — Invite de commandes, `cd /d %USERPROFILE%\buzzdare && npx expo start`,
Expo Go connecté au compte `duxfrot` (le PC aussi : `npx expo login`, fait), 2ᵉ joueur dans le navigateur sur `localhost:8081`.
Changer de branche : `cd /d %USERPROFILE%\buzzdare && git fetch && git checkout -f NOM && npm install && npx expo start --clear`.

**Supabase (en ligne)** : organisation « Buzzdare », projet « Buzzdare » (réf. `snozserzutyswufdbyyo`, Irlande eu-west-1, offre gratuite),
connecté à Claude par le connecteur Supabase.
- Appliqué : migration `20261214144831_foundation` (via le connecteur), fonction `delete-account` (v1, JWT vérifié), Cron `buzzdare-purge-abandoned-signups`.
- Appliqué le 14/12/2026 par l'utilisateur (SQL Editor, fichier unique `buzzdare-etapes-2-et-3.sql` en une transaction) : migrations `20261214150000_games_lobby` et `20261214153633_games_core_loop` (historique enregistré). Vérifié : tables, 15 défis, `pg_net`, Cron `buzzdare-game-tick` + `buzzdare-cleanup-games`.
  Le connecteur ne peut pas appliquer ces migrations lui-même (il demande une confirmation humaine que ce client annule automatiquement) : pour les étapes suivantes, donner un fichier `.sql` à coller.
- Réglage fait : Authentication → Sign In / Providers → User Signups → **Confirm email désactivé** (tests). Pas encore fait (non bloquant) : Site URL / Redirect URLs, Realtime → « Allow public access » désactivé.
- Valeurs publiques de l'app : dans `.env.development` (commité exprès : URL + clé publishable, jamais de clé secrète). Un autre projet : `.env.local`.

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

### Étape 3 — fait (branche `step-3-core-loop`, fusionnée sur `main`)
- [x] Base (`20261214153633_games_core_loop.sql`) : catalogue `challenges` (15 défis Chill en/fr, paires de genres), `game_challenges` (machine à états), jetons push privés, horloge `private.game_tick()` chaque minute (Cron) : planification aléatoire selon la fréquence, envoi + push générique via `pg_net` (titre localisé, jamais le texte du défi), zap (10 min / 3 min avec un autre joueur) avec réattribution à un AUTRE joueur et attente d'un cycle, refus auto après 60 s (+5 s), fin de partie + « dernier appel » de 10 min.
- [x] RPC : `get_game_state` (remplace `get_lobby` ; texte révélé seulement une fois ouvert, horloge du serveur), `open_challenge`, `answer_challenge`, `use_joker`, `report_challenge`, `validate_challenge` (par la cible ou un témoin), `register_push_token` / `unregister_push_token` ; `get_my_active_game` renvoie aussi la dernière partie finie depuis moins de 12 h (résultats).
- [x] App : carte du défi (buzzé / révélé + 60 s / « Tu l'as fait ? » / en attente de confirmation), joker, confirmations, tableau des scores en direct (ex aequo = même rang), résultats (médailles, gagnant, score commun en Couple), dernier appel, accueil « Voir les résultats », notifications (permission, jeton, ouverture de la partie au toucher), bandeau quand les notifications sont indisponibles ou refusées. Textes en/fr.
- [x] Vérifications : base 244 tests OK (dont le fichier SQL unique), Jest 43, `tsc` + `expo lint` OK, parcours web 40/40, captures vérifiées.
- [x] **Test de l'utilisateur (14/12/2026, iPhone Expo Go + navigateur)** : création, code, salon, lancement, défi reçu, révélé, accepté, réussi, confirmé par l'autre joueur, fin de partie : OK.
  Constat : **aucun jeton push** enregistré → normal, Expo Go n'a plus les notifications depuis le SDK 53 (FAQ Expo). Diagnostic ajouté (`enablePushNotifications` renvoie la raison ; bandeau dans l'app).

### Étape 3 — reste à faire
- [ ] Tester les vraies notifications avec un **development build** (iPhone : Apple Developer 99 $/an + `eas device:create` ; Android : Firebase). Mode Focus / économie de batterie, app fermée.
- [ ] Étape 7 : traiter les reçus Expo (jetons invalides), limiter les push si un joueur a coupé les notifications.

### Étape 4 — fait (branche `step-4-subscriptions`)
- [x] Base (`20261214171500_subscriptions.sql`) : `public.apply_store_plan` (clé serveur seulement ; plans « manual » jamais touchés ; date passée = gratuit), `get_my_plan` renvoie aussi `source` et `expires_at`, limite d'une synchro / 10 s / joueur (`claim_store_sync`).
- [x] Edge Functions (déployées sur le projet de dev le 14/12/2026, inertes tant que les secrets manquent) : `sync-subscription` (JWT, synchro du seul appelant), `revenuecat-webhook` (sans JWT, en-tête secret, revérifie tout auprès de l'API v2 de RevenueCat), `delete-account` v2 (supprime aussi le client RevenueCat). Code partagé : `supabase/functions/_shared/`.
  Vérifié : le webhook déployé répond 500 `SERVER_MISCONFIGURED` (secrets absents), donc il démarre.
- [x] App : `react-native-purchases` 12.2 (pas de plugin) ; `src/lib/subscriptions.ts` (clé Test Store dans Expo Go / builds de dev, clés stores en release, jamais la clé test en release), écran `/plans` (offres, prix du store, essai, achat, restauration, gestion, mentions légales), bouton « Voir les offres » sur une option verrouillée, entrée dans Réglages, connexion au store pour le joueur connecté + synchro au démarrage, déconnexion du store à la sortie / suppression ; avertissement « l'abonnement n'est pas résilié » avant suppression du compte.
- [x] Vérifications : base 271 tests OK (dont les fichiers SQL à coller), Deno 7 tests + check + lint, Jest 47, `tsc` + `expo lint`, parcours web 45/45, export natif iOS/Android OK.

- [x] Configuration RevenueCat faite par l'utilisateur (15/12/2026) : projet Buzzdare, Test Store (clé publique dans `.env.development`), produits `buzzdare_standard_monthly` (4,99 $, essai 3 j) et `buzzdare_premium_monthly` (7,99 $, essai 3 j par erreur, sans importance en test), entitlements `standard` / `premium` (+ l'exemple `buzzdare_pro`, ignoré), offre `default` avec les packages `premium` et `standart` (faute de frappe, sans effet : l'app reconnaît aussi l'identifiant du produit), webhook vers `revenuecat-webhook`, 3 secrets Supabase. SQL de l'étape 4 collé.
  Vérifié par Claude : webhook authentifié (200) et appel à l'API RevenueCat OK.
- [x] **Test de l'utilisateur (15/12/2026, Expo Go)** : achat Premium dans le Test Store → webhooks `INITIAL_PURCHASE` et `RENEWAL` reçus, synchro de l'app OK, plan `premium` (source `revenuecat`) côté serveur.
  Constats et corrections : (1) dans le Test Store un « mois » dure ~5 min et le webhook de renouvellement arrive avant que la nouvelle période soit visible → plan gratuit ~1 min à chaque renouvellement → **marge de 10 min** pour les plans des stores (`private.store_grace`, migration `20261214233718_store_plan_grace`, appliquée par le connecteur) + l'écran « Créer une partie » relance une synchro si le store en sait plus que le serveur ; (2) une partie Couple avec « C'est moi qui décide » ne reçoit aucun défi → notes « Bientôt » sur les options pas encore prêtes (`COMING_SOON` dans `src/lib/plans.ts`) ; (3) score de complicité qui chevauchait son titre → hauteurs de ligne des grands chiffres.

### Étape 4 — reste à faire (plus tard)
- [ ] App Store Connect / Google Play (produits réels en euros, essai 3 jours sur Standard seulement), accès sandbox limité aux testeurs, projet de production (étape 7).

### Étape 5 — fait (branche `step-5-content`, fusionnée sur `main`)
- [x] Contenu : `content/challenges/<mode>.json`, **630 défis** en/fr = 7 modes × 3 intensités × 30 (demande de l'utilisateur : « 30 pour chaque mode et chaque intensité »). Les 15 défis Chill de l'étape 3 sont repris à l'identique (mêmes clés).
  Règles suivies : rien de sexuel/nudité, pas d'alcool (toasts à l'eau/soda/verre imaginaire), aucun danger, rien d'illégal, pas de lieux publics ni d'inconnus ; bisous/câlins seulement en Couple ; Extreme = gênant mais jamais dangereux, sans restriction de paires (spec) ; Couple = toujours « any » (convient à tous les couples, et aux joueurs « préfère ne pas dire ») ; Sneaky et Duel = toujours avec un autre joueur ; bras de fer / concours de pompes en Duel et « squats en se tenant la main » en Move = paires de même genre.
- [x] Outil : `scripts/content/build-challenges.mjs` (`npm run content:check` / `npm run content:sql`) : vérifie (mots interdits par langue, `{target}`, longueur ≤ 200, doublons, nombre par mode/intensité) et écrit `supabase/seed/challenges.sql` (mise à jour en place par clé, défis retirés = désactivés, jamais supprimés).
- [x] Base : migration `20261215001240_challenge_content` (**appliquée par le connecteur le 15/12/2026**, version enregistrée par Supabase, fichier local renommé en conséquence) : colonne `key` (+ remplie automatiquement pour un défi ajouté à la main), choix des défis = pas encore utilisés dans la partie, de l'intensité de la partie d'abord, puis plus basses, jamais plus hautes. Vérifié en ligne : les 15 défis existants ont exactement les clés du fichier d'import.
- [x] App : toutes les options de mode sont jouables ; notes « Bientôt » affichées sous l'option concernée ; seul Duel garde une note (étape 6 : les deux joueurs buzzés + points au gagnant).
- [x] Vérifications : base 339 tests OK (nouveau `content.test.sql` : comptes, clés Node = PostgreSQL, import lancé 2 fois, ordre de tirage dans chaque mode, paires de genres avec le vrai contenu, Couple), Jest 48, `tsc` + `expo lint`, parcours web 48/48.

- [x] L'utilisateur a collé `buzzdare-etape-5-defis.sql` (15/12/2026 ; vérifié : 630 défis actifs, 90 par mode, aucun doublon) et validé l'étape → fusionnée sur `main`.

### Étape 5 — reste à faire
- [ ] Plus tard (spec) : 200+ défis par mode, même fichiers et même import. Relecture humaine des défis avant publication (surtout Extreme).

### Étape 6 — fait (branche `step-6-premium`)
- [x] Base (`20261215020000_premium_options.sql`) : pause par joueur (journée et week-end), envoi de défis par l'admin (`admin_send_challenge` : défi surprise du catalogue, ou défi écrit avec « C'est moi qui décide » / « Je mène le jeu », vérifié par `private.dare_text_problem`), délai réglable avant de rebuzzer un joueur (`set_admin_cooldown`, 10 min par défaut), parties « l'admin décide » (rien d'automatique, rien de réattribué), duels à deux (2 défis liés, les deux buzzés, « j'ai gagné / j'ai perdu », gagnant 1, perdant 0,5, désaccord 0,5 chacun, refus/expiration/joker/pause = duel annulé pour les deux), push de confirmation (cible, ou l'admin pour un défi écrit ; Sneaky : « Tu étais la cible d'une mission secrète ! »).
- [x] App : panneau de l'admin (`src/components/admin-panel.tsx`), pause/reprise, carte de duel, mission secrète (cible + indice, révélation), défis « écrits par l'admin », joueurs en pause dans les scores, notes « Bientôt » supprimées, notifications de confirmation qui ouvrent la partie, textes en/fr.
- [x] Vérifications : base 425 tests OK (dont 86 nouveaux, et le fichier à coller testé tel quel), Jest 49, `tsc` + `expo lint`, parcours web 59/59 + captures regardées.

- [x] **Changement demandé par l'utilisateur (15/12/2026)** : le délai avant de rebuzzer le même joueur ne se règle plus pendant la partie. C'est une option de l'écran « Créer une partie », affichée seulement quand l'admin joue ET buzze (« Je joue et j'envoie des défis en plus », ou « C'est moi qui décide » en jouant) ; 10 min par défaut (gratuit), les autres valeurs (aucun, 5, 15, 30) demandent Standard. L'admin qui ne joue pas n'a aucune limite. Migration `20261215130000_admin_cooldown_at_creation` (`set_admin_cooldown` supprimée, `create_game` reçoit `p_admin_cooldown`, `private.admin_cooldown_applies`). Base 433 tests OK, Jest 50, `tsc` + `expo lint`, parcours web 61/61.

### Étape 6 — reste à faire
- [x] `buzzdare-etape-6.sql` collé par l'utilisateur (vérifié en ligne).
- [x] Migration `20261215130000_admin_cooldown_at_creation` installée en ligne.
- [x] Feu vert de l'utilisateur (15/12/2026) → fusion sur `main`.

### Étape 7 — fait (branche `step-7-safety`, partie de `main` après l'étape 6)
- [x] Base (`20261215140000_safety.sql`) : `private.reports` (joueur ou défi écrit, raison, note ≤ 300, un signalement par joueur et partie / par défi), `private.blocks` ; RPC `report_player`, `report_written_dare` (annule le défi s'il n'est pas fini), `block_player`, `unblock_player`, `get_my_blocks`, `get_my_writing_allowed` ; déclencheurs : pas de partie commune entre joueurs bloqués (`GAME_NOT_AVAILABLE`), l'admin ne buzze pas un joueur bloqué (`PLAYER_NOT_AVAILABLE`), 3 signalements de défis écrits par 3 joueurs en 30 jours = plus d'écriture (`WRITING_SUSPENDED`) ; tirage des défis sans paire bloquée.
- [x] Base (`20261215150000_push_receipts.sql`) : chaque envoi de push garde ses jetons (`private.push_batches`), Cron `buzzdare-push-results` toutes les 5 min : tickets puis reçus Expo (après 15 min), jetons `DeviceNotRegistered` supprimés.
- [x] App : « ⋯ » sur les joueurs (salon, scores, résultats) → Signaler (raison) / Bloquer (confirmation) ; « Signaler ce défi » sur un défi écrit ; Réglages → Joueurs bloqués (`/blocked-players`, car `/blocked` est l'écran des moins de 18 ans) ; textes en/fr.
- [x] Android : R8 + réduction des ressources (`expo-build-properties` 58.0.12), vérifié par `expo prebuild`. Textes légaux mis à jour (toujours des brouillons).
- [x] Docs : `docs/milestones/07-safety-and-stores.md` (checklist des stores, requête pour lire les signalements), `docs/GUIDE-FR.md` sections 6 quinquies et 8 bis.
- [x] Vérifications : base 470 tests OK, Jest 52, `tsc` + `expo lint`, parcours web 69/69, Mobile Release Check 0 problème.

- [x] **Défis v2 (15/12/2026, demande de l'utilisateur : « salement nuls, trop bisounours même en extrême, sois original »)** : les 630 défis réécrits (mêmes règles de contenu, mais téléphone/réseaux, confessions, roasts sans physique ni famille, drague verbale, bouffe dégueu sans danger, règles qui durent, duels avec enjeu, Couple plus charmeur). Photos du téléphone : toujours une porte de sortie si c'est trop perso ; personne d'autre ne fouille le téléphone. `npm run content:check` OK, base 470+ tests OK. Fichier `buzzdare-defis-v2.sql` collé par l'utilisateur le 15/12/2026, vérifié en ligne : 630 défis actifs (90 par mode), 625 anciens désactivés (5 textes identiques mis à jour en place).

### Nouveau look (15/12/2026, demande de l'utilisateur : « améliore l'apparence globale de l'app ») — branche `design-refresh`
- [x] Identité « soirée lumière noire » : fond violet nuit `#170B33`, jaune buzzer + bord rose (comme l'icône), une couleur fluo par mode ; police Bricolage Grotesque (remplace Fredoka) ; boutons « buzzer » qui s'enfoncent ; listes en un seul panneau ; plus de libellés en majuscules. Notes : `docs/DESIGN.md`.
- [x] Moments forts : écran « You've been Buzzed! » dans la couleur du mode avec un gros buzzer qui vibre (Reanimated, respecte « réduire les animations », retour haptique) ; défi en carte papier inclinée avec barre des 60 s ; code du salon en 4 touches ; accueil avec les 7 modes en tuiles (un tap ouvre « Créer une partie » avec ce mode, ou explique le cadenas) ; écran de démarrage avec 3 vrais défis en éventail ; résultats avec trophée.
- [x] Icône iOS, favicon, fond de l'écran de lancement et de l'icône Android passés au violet nuit.
- [x] Vérifié : `tsc`, `expo lint`, Jest 52, parcours web 75/75 (4 nouveaux : tuiles de l'accueil), captures de tous les écrans regardées (en/fr).
- [x] Feu vert de l'utilisateur (16/12/2026) → fusionné sur `main` (via `languages`).

### 7 langues (15/12/2026, demande de l'utilisateur : « rajoute l'italien, l'espagnol, le portugais, le néerlandais et l'allemand ») — branche `languages` (partie de `design-refresh`)
- [x] Base (`20261215170000_languages.sql`) : colonnes `text_de`, `text_es`, `text_it`, `text_nl`, `text_pt` sur `challenges` (5 à 200 caractères) ; `private.challenge_text` choisit la langue du joueur (anglais si pas traduit) ; `private.push_text` (titres et textes des notifications dans les 7 langues) utilisé par `send_pushes` ; filtre des défis écrits complété (mots interdits en allemand, espagnol, italien, néerlandais, portugais ; « ß » = « ss » ; bisous et câlins réservés au mode Couple dans chaque langue).
- [x] Contenu : les 630 défis traduits dans les 5 langues (tutoiement, prénom répété au lieu de « il/elle » pour rester neutre, tournures et références locales : virelangues, « Fra Martino », « língua do P »…). Le contrôle (`npm run content:check`) vérifie chaque langue : règles de contenu, `{target}`, doublons, longueur.
- [x] App : `src/i18n/languages.ts` (liste des langues et leur nom dans leur langue), fichiers `locales/de|es|it|nl|pt.json` (452 textes chacun, mentions légales comprises) et `native/*.json` (nom de l'app, autorisations iOS) ; `app.json` : `locales` et `supportedLocales` (choix de la langue par app dans les réglages du téléphone) ; langue du téléphone = la première de sa liste que l'app connaît ; Réglages → Langue avec les 7 langues ; la langue du profil (serveur) suit celle de l'app à chaque ouverture (avant, seulement au changement dans les Réglages).
- [x] Tests : base 545 OK (nouveau `languages.test.sql`, contrôles du catalogue dans les 7 langues), Jest 78 (clés, `{{variables}}` et balises identiques dans chaque langue), parcours web 82/82 (nouveau parcours L : téléphone néerlandais, serveur prévenu, passage à Deutsch, choix gardé), captures dans les 5 nouvelles langues regardées (rien de coupé). Mise à jour simulée sur une copie de la base de production : 630 défis traduits, tous les tests passent ensuite.
- [x] `buzzdare-langues.sql` collé par l'utilisateur (15/12/2026) ; vérifié en ligne : migration `20261215170000 languages` enregistrée, 630 défis actifs traduits dans les 5 langues (90 par mode), `push_text` en place et utilisé par `send_pushes`, repli sur l'anglais pour une langue inconnue.
- [x] Test de l'utilisateur sur iPhone (notifications reçues) et feu vert (16/12/2026) → fusionné sur `main` avec `design-refresh`.

### Étape 7 — reste à faire
- [x] `buzzdare-etape-6-delai.sql` et `buzzdare-etape-7.sql` collés par l'utilisateur (15/12/2026 ; vérifié : versions 20261215130000/140000/150000, une seule `create_game`, 2 déclencheurs de garde, Cron `buzzdare-push-results`). Il a vu une erreur : sans doute un fichier relancé une 2ᵉ fois (refusé en bloc, sans effet).
- [x] Test de l'utilisateur et feu vert (15/12/2026) → fusion sur `main`.
- [ ] Publication (avec l'utilisateur, pas à pas) : projet Supabase de production, textes légaux définitifs en ligne, comptes Apple/Google, produits des stores, test fermé Google (12 testeurs, 14 jours), captures, compte de test pour les vérificateurs, `eas build` / `eas submit`. Révocation du jeton Apple seulement si la connexion Apple est activée.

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
| Horloge du jeu | Cron chaque minute + fonction SQL (pas d'Edge Function) | Tout reste dans la base, transactionnel et testable ; précision d'une minute suffisante (spec). |
| Push | Envoyés par la base via `pg_net` vers le service Expo, titre localisé, données = id de la partie | Jamais le texte du défi (spec) ; le téléphone recharge l'état. |
| Fin de partie | « Dernier appel » de 10 min pour finir/confirmer les défis acceptés avant la fin | Ne pas perdre un point parce que le temps s'arrête pendant un défi. |
| Défi avec un autre joueur | Confirmé par la cible **ou** n'importe quel autre joueur (témoin) ; sans confirmation = 0 | Spec : « confirmed by the target or a witness before points count ». |
| Horloge du téléphone | Les minuteurs utilisent l'heure du serveur (`server_time`) | Un téléphone mal réglé ne fausse pas les 60 s. |
| Réglages de dev | `.env.development` commité (valeurs publiques) | L'utilisateur n'a plus de fichier à éditer pour lancer l'app. |
| Abonnements | RevenueCat ; le serveur revérifie chaque achat auprès de l'API REST v2 (jamais le contenu du webhook ni l'app) | Spec : droits vérifiés côté serveur ; robuste à l'ordre des événements. |
| Écran des offres | Écran maison (pas les paywalls RevenueCat) | Textes fr/en et design de l'app, rien à configurer de plus dans RevenueCat. |
| Tests d'achat | Test Store de RevenueCat (marche dans Expo Go) | Pas besoin de compte Apple/Google pour tester l'étape 4. |
| Fin d'un plan acheté | Marge de 10 min après la date de fin (sauf remboursement : immédiat) | Un renouvellement peut être signalé un peu après la fin de la période. |
| Contenu des défis | Fichiers JSON par mode + script de contrôle + import SQL idempotent (clé = mode + MD5 du texte anglais) | Spec : « JSON plus an import script » ; corriger le français garde le défi, retirer un défi le désactive sans casser les parties passées. |
| Données vs migration | Les défis sont des **données** (`supabase/seed/`), pas une migration | On peut les mettre à jour souvent sans toucher au schéma. |
| Tirage | Défis pas encore vus dans la partie, intensité de la partie d'abord, puis plus basse | L'intensité choisie se sent dès le début ; jamais au-dessus du choix de l'admin. |
| Langues | 7 : en, fr, de, es, it, nl, pt ; portugais du Brésil, espagnol neutre (ni « vosotros » ni mots trop régionaux) ; noms des modes gardés en anglais | Plus grands publics ; une seule version par langue. Une version Portugal reste possible. |
| Traduction manquante | Anglais (défis, notifications, textes) | Jamais d'écran vide ; on peut ajouter une langue petit à petit. |
| Langue du serveur | Celle de l'app, envoyée au profil à chaque ouverture | Les défis et notifications suivent même si le téléphone change de langue. |
| Pause | Aussi en partie « journée » (la spec cite le week-end) ; un défi pas encore ouvert est annulé sans pénalité | Une journée de 12 h a aussi besoin de pauses ; pas de défi qui arrive pendant la pause. |
| Défis écrits par l'admin | Seulement avec « C'est moi qui décide » ou « Je mène le jeu » (Premium) ; liste de mots refusés côté serveur ; toujours une confirmation | Spec : « (c) … send a challenge they wrote » + « moderation check » ; le signalement arrive à l'étape 7. |
| Duel | Deux défis liés ; gagnant 1, perdant 0,5, désaccord 0,5 chacun ; pas de témoin | Spec : « Both confirm the winner » ; le perdant a participé (comme un défi raté). |
| « L'admin décide » | Rien d'automatique, un défi non ouvert n'est pas réattribué | L'admin contrôle tout ; sinon le jeu enverrait des défis à sa place. |

## Notes techniques pour reprendre
- Tests iPhone : `scripts/ios-sim/README.md`. Les « simulateurs cloud » Expo ne sont pas encore ouverts sur le compte
  `duxfrot` (liste d'attente) : on passe par un bac à sable macOS EAS (budget `01a27251-4fa2-7dcf-b15d-75e92ecf6821`,
  33 min utilisées sur 60 le 14/12/2026 ; 3 builds non utilisés).
- À vérifier dans un vrai build iOS : le bouton Apple en français (dans Expo Go il reste en anglais, Expo Go n'est pas traduit).
- Le bac à sable de Claude ne joint pas `api.expo.dev` : installer avec `EXPO_OFFLINE=1 npx expo install <paquet>`.
- Supabase CLI v3 (nov. 2026) : `db push --remote` pour la base en ligne, `functions deploy` vise le projet lié et demande confirmation.
- Les nouveaux projets Supabase gratuits ne peuvent plus modifier les modèles d'email sans SMTP perso (depuis le 03/06/2026).
- Le serveur d'email par défaut de Supabase n'écrit qu'aux membres de l'équipe du projet (2 emails/heure).
