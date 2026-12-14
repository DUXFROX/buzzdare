# Buzzdare — avancement et reprise

> **Si Claude s'arrête en route :** dans la même conversation, écris « continue ».
> Dans une nouvelle conversation : « Reprends Buzzdare depuis github.com/DUXFROX/buzzdare (branche indiquée ci-dessous) et lis docs/PROGRESS.md ».

## Où on en est

**Étape 1 — fondations (compte, âge, profil, base de données)** : en cours sur la branche `step-1-foundation`.
La branche `main` ne contient que le modèle Expo de départ ; elle recevra l'étape 1 une fois vérifiée.

### Étape 1 — fait
- [x] Projet Expo SDK 58 (React Native 0.88, React 19.3, Expo Router 58, TypeScript 6), dépendances installées.
- [x] Config Supabase CLI v3 : `supabase/config.jsonc` (validée avec `supabase config validate`).
- [x] Migration `supabase/migrations/20261214000000_foundation.sql` : tables `profiles` / `profile_private`, RPC, bucket `avatars`, RLS.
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

### Étape 2 — prévu (créer/rejoindre une partie)
- Tables `games` / `game_players`, code à 4 chiffres unique parmi les parties actives, limitation des essais, lobby en temps réel (Supabase Realtime), 2 à 10 participants.
- Redéfinir `private.can_see_profile()` pour voir pseudo + photo des joueurs de la même partie (le genre reste privé).
- Toute RPC et règle de jeu doit exiger `private.has_profile(auth.uid())` : c'est la seule preuve côté serveur que le contrôle 18+ a eu lieu.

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

## Notes techniques pour reprendre
- Tests iPhone : `scripts/ios-sim/README.md`. Les « simulateurs cloud » Expo ne sont pas encore ouverts sur le compte
  `duxfrot` (liste d'attente) : on passe par un bac à sable macOS EAS (budget `01a27251-4fa2-7dcf-b15d-75e92ecf6821`,
  33 min utilisées sur 60 le 14/12/2026 ; 3 builds non utilisés).
- À vérifier dans un vrai build iOS : le bouton Apple en français (dans Expo Go il reste en anglais, Expo Go n'est pas traduit).
- Le bac à sable de Claude ne joint pas `api.expo.dev` : installer avec `EXPO_OFFLINE=1 npx expo install <paquet>`.
- Supabase CLI v3 (nov. 2026) : `db push --remote` pour la base en ligne, `functions deploy` vise le projet lié et demande confirmation.
- Les nouveaux projets Supabase gratuits ne peuvent plus modifier les modèles d'email sans SMTP perso (depuis le 03/06/2026).
- Le serveur d'email par défaut de Supabase n'écrit qu'aux membres de l'équipe du projet (2 emails/heure).
