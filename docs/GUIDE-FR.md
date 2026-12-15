# Buzzdare — guide pas à pas (étapes 1 à 4)

Ce guide t'explique, sans jargon, ce que **toi** tu dois faire pour faire tourner l'app sur ton téléphone. La version technique (en anglais) est dans le [README](../README.md).

> **En bref :** sur ton PC, une fenêtre noire fait tourner l'app ; sur ton iPhone, Expo Go l'ouvre. Ta base Supabase est déjà prête (étapes 1 à 3 installées le 14 décembre 2026).

---

## 1. Installer les outils (une seule fois) — ✅ fait

| Outil | Où | À quoi ça sert |
|---|---|---|
| **Node.js** (version « LTS ») | https://nodejs.org | Fait tourner les outils de développement. |
| **Git** | https://git-scm.com | Télécharge le code depuis ton GitHub. |
| **Expo Go** | App Store / Google Play, sur ton téléphone | Ouvre l'app pendant le développement, sans passer par les stores. |

Sur Windows, utilise toujours l'**Invite de commandes** (touche Windows → tape `cmd` → Entrée). PowerShell refuse souvent `npx`.

## 2. Récupérer le code (une seule fois) — ✅ fait

```
cd /d %USERPROFILE% && git clone https://github.com/DUXFROX/buzzdare.git && cd buzzdare && npm install
```

Le code est dans `C:\Users\Edouard\buzzdare`. Pour récupérer une nouvelle version que Claude a préparée :

```
cd /d %USERPROFILE%\buzzdare && git pull
```

Si Claude te dit de changer de branche (nouvelle étape) : `git fetch` puis `git checkout NOM-DE-LA-BRANCHE`, puis `npm install`.

## 3. La base de données (Supabase) — ✅ faite

Supabase, c'est le « serveur » de l'app : les comptes, les parties, les défis, les scores. Les étapes 1 à 5 sont installées sur ton projet `snozserzutyswufdbyyo` (630 défis compris). Pour l'étape 6, colle le fichier `buzzdare-etape-6.sql` (section 6 quater).

Quand une nouvelle étape modifie la base, Claude te donne un fichier `.sql` : Supabase → **SQL Editor** → **New query** → colle tout le fichier → **Run** (si Supabase demande une confirmation, confirme). **Une seule fois par fichier.**

## 4. Réglages de connexion dans Supabase — ✅ faits

- **Authentication → Sign In / Providers → User Signups → Confirm email : désactivé** pendant les tests (le service d'email gratuit de Supabase n'écrit qu'à ton équipe, environ 2 emails par heure). On le réactivera avec un vrai service d'email avant d'inviter des gens (section 8).
- Pour plus tard (connexion Apple/Google, liens par email) : **URL Configuration** → Site URL `buzzdare://`, Redirect URLs `buzzdare://**` (et `exp://**` seulement tant que tu testes seul dans Expo Go).

> ⚠️ **Ce projet Supabase est ton projet de développement.** Pour la sortie publique (étape 7), on créera un projet séparé « production » avec des réglages stricts.

## 5. Relier l'app à ta base — rien à faire

Les deux réglages publics du projet de développement sont déjà dans le fichier `.env.development`. (Pour un autre projet Supabase : copie `.env.example` en `.env.local` et remplis-le.) **Ne mets jamais** la clé « secret » (`sb_secret_...`) ni le mot de passe de la base dans l'app ou sur GitHub.

## 6. Lancer l'app (à chaque fois)

1. Ouvre l'Invite de commandes (`cmd`) et colle :
```
cd /d %USERPROFILE%\buzzdare && npx expo start
```
2. **Laisse cette fenêtre ouverte** tant que tu testes : c'est elle qui fait tourner l'app. Tu peux la réduire, pas la fermer.
3. iPhone (même Wi-Fi que le PC) : ouvre Expo Go et touche ton PC sous « Development servers », ou scanne le QR code avec l'appareil photo.
4. **2ᵉ joueur** : dans le navigateur du PC, va sur `localhost:8081` (ou un 2ᵉ téléphone avec Expo Go).

Si ça bloque :
- Expo Go reste sur « Opening project… » et la fenêtre demande de te connecter (« log in with your Expo account ») : Ctrl+C, puis `npx expo login` (une seule fois, le même compte qu'Expo Go), puis relance.
- Wi-Fi d'école, réseaux différents : `npx expo start --tunnel`.
- Après un changement de réglages : Ctrl+C puis `npx expo start --clear`.

## 6 bis. Abonnements (étape 4) : RevenueCat

RevenueCat gère les paiements des abonnements pour nous (App Store et Google Play). Pour tester **sans compte Apple ni Google**, il a un faux magasin, le **Test Store**, qui marche même dans Expo Go. C'est gratuit.

1. **Base de données :** colle le fichier `buzzdare-etape-4.sql` dans Supabase → SQL Editor → **Run** (une seule fois).
2. **Compte :** crée un compte sur https://app.revenuecat.com, puis un projet **Buzzdare**.
3. **Test Store :** menu **Apps and providers**. S'il n'y a pas encore de « Test Store », crée-le.
4. **Produits :** **Product catalog → Products → onglet Test Store → + New**. Crée deux abonnements mensuels :
   - `buzzdare_standard_monthly` : 5 €, avec un essai gratuit de 3 jours si l'option existe ;
   - `buzzdare_premium_monthly` : 8 €.
5. **Droits (« Entitlements ») :** **Product catalog → Entitlements**. Crée `standard` (rattache-lui le produit Standard) et `premium` (rattache-lui le produit Premium). Écris les noms exactement comme ça, en minuscules.
6. **Offre (« Offering ») :** **Product catalog → Offerings**. Dans l'offre `default`, mets deux « packages » : un nommé `standard` avec le produit Standard, un nommé `premium` avec le produit Premium.
7. **Clés :** **Project settings → API keys**.
   - Copie la clé publique du **Test Store** (elle commence par `test_`) et envoie-la à Claude : elle est publique, il la mettra dans l'app.
   - Crée une **clé secrète v2** (« + New secret API key ») avec les droits *Customer information : read & write* et *Project configuration : read*. Elle commence par `sk_`. **Ne l'envoie à personne, même pas à Claude** : tu vas la mettre directement dans Supabase (point 9).
   - Note l'identifiant du projet (il commence par `proj`, on le voit dans les réglages ou dans l'adresse de la page).
8. **Webhook :** **Integrations → Webhooks → Add new webhook**.
   - URL : `https://snozserzutyswufdbyyo.supabase.co/functions/v1/revenuecat-webhook`
   - Authorization header : le code secret que Claude t'a donné pour le webhook.
   - Environnement : les deux (sandbox et production). Événements : tous.
9. **Secrets dans Supabase :** **Edge Functions → Secrets → Add new secret**, trois fois :
   - `REVENUECAT_API_KEY` = la clé secrète `sk_...`
   - `REVENUECAT_PROJECT_ID` = l'identifiant `proj...`
   - `REVENUECAT_WEBHOOK_AUTH` = le même code secret que dans le webhook (point 8)

Pour tester : Réglages → **Offres et abonnement** → choisis une offre. Le Test Store affiche un faux paiement : confirme-le. Ton offre change tout de suite, et les options payantes se débloquent dans « Créer une partie ». Liste complète : [étape 4](milestones/04-subscriptions.md).

Les vrais paiements (App Store, Google Play) viendront plus tard, avec le compte Apple Developer (99 $/an) et la Google Play Console (25 $ une fois).

## 6 ter. Les défis (étape 5)

Les 630 défis (7 modes × 3 intensités × 30, en anglais et en français) se trouvent dans le fichier `buzzdare-etape-5-defis.sql` que Claude t'envoie.

1. Télécharge le fichier, puis ouvre-le avec le Bloc-notes (clic droit → Ouvrir avec → Bloc-notes).
2. **Ctrl+A** (tout sélectionner) puis **Ctrl+C** (copier).
3. Supabase → menu de gauche **SQL Editor** → **New query** → clique dans la grande zone de texte → **Ctrl+V** (coller).
4. Bouton **Run** en bas à droite (si Supabase demande une confirmation, confirme).
5. Résultat attendu en bas : « Success. No rows returned ».

Le recoller plus tard ne crée pas de doublons. Quand Claude ajoute ou corrige des défis, il te renvoie une nouvelle version du fichier, à coller de la même façon.

## 6 quater. Les options Premium (étape 6)

1. **Base de données :** colle le fichier `buzzdare-etape-6.sql` dans Supabase → **SQL Editor** → **New query** → **Run** (une seule fois, comme pour les défis : Bloc-notes, Ctrl+A, Ctrl+C, puis Ctrl+V dans Supabase). Résultat attendu : « Success. No rows returned ».
2. **Ce qui change dans l'app :**
   - parties « journée » et « week-end » : bouton **Faire une pause** (et **Reprendre le jeu**) ;
   - avec « C'est moi qui décide », « Je joue et j'envoie des défis en plus » ou « Je mène le jeu (sans jouer) » : un panneau **Buzzer un joueur** pour l'admin (défi surprise, ou défi écrit par toi avec « C'est moi qui décide » et « Je mène le jeu ») et le **délai** avant de rebuzzer le même joueur ;
   - **Duel** : les deux joueurs reçoivent le duel, puis chacun touche « J'ai gagné » ou « J'ai perdu » ;
   - **Sneaky** : la cible est prévenue quand la mission est révélée.

## 7. Tester

Listes à cocher (en anglais) : [étape 1](milestones/01-foundation.md) (comptes, âge, profil), [étape 2](milestones/02-lobby.md) (parties, code, salon), [étape 3](milestones/03-core-loop.md) (défis, minuteur, joker, scores, résultats), [étape 4](milestones/04-subscriptions.md) (abonnements), [étape 5](milestones/05-content.md) (défis de tous les modes), [étape 6](milestones/06-premium.md) (options Premium).

Pour une partie de test rapide : choisis « Toutes les 5 à 10 min », puis « Terminer la partie » pour voir les résultats.

> **Astuce test :** si tu entres une date de moins de 18 ans, le téléphone est bloqué (c'est voulu). En développement, un bouton « Réinitialiser (développement uniquement) » permet de le débloquer.

## 8. Plus tard, avant d'inviter tes potes

| À faire | Pourquoi |
|---|---|
| Brancher un service d'email (Resend, Brevo, Postmark…) dans Authentication → Emails → SMTP Settings | Sinon personne d'autre que toi ne reçoit les emails (confirmation, mot de passe oublié). |
| Réactiver **Confirm email** et ajouter `{{ .Token }}` dans les modèles d'email « Confirm signup » et « Reset password » | L'app accepte alors le code à 6 chiffres et le lien. |
| Faire un « development build » (une vraie version de test de l'app, installée sur ton téléphone) | **Indispensable pour les notifications** (Expo Go n'en a plus) et pour les abonnements (étape 4). Sur iPhone, il faut le compte **Apple Developer** (99 $/an, obligatoire aussi pour publier sur l'App Store). Voir [étape 3](milestones/03-core-loop.md). |
| Activer Apple et Google (README, section 5) | Connexion en un geste. Apple est obligatoire sur iPhone dès que Google est proposé. Pour Apple dans Expo Go, ajoute `host.exp.Exponent` aux Client IDs seulement le temps de tes tests en solo. |

## 9. Ce qu'il faut savoir (risques et limites, en toute honnêteté)

- **Âge** : c'est une déclaration (comme toutes les apps 18+). Le serveur re-vérifie la date et supprime aussitôt le compte d'un mineur, mais quelqu'un qui ment sur sa date peut passer. Le blocage du téléphone saute si on réinstalle l'app ; le serveur, lui, refuse toujours les moins de 18 ans.
- **Emails** : sans service d'email à toi, seule ton adresse reçoit les emails Supabase (voir section 8).
- **Apple** : avant la publication (étape 7), il faudra aussi révoquer le jeton Apple quand un compte créé avec Apple est supprimé (règle Apple). C'est noté dans le code.
- **Textes légaux** : ce sont des brouillons. Il faudra les compléter (coordonnées de l'éditeur…), les faire relire, et les mettre en ligne sur une page web (les stores demandent une URL).
- **Supabase gratuit** : un projet inactif pendant une semaine est mis en pause (un clic pour le relancer).
- **Comptes inachevés** : un compte qui n'a jamais créé son profil est supprimé automatiquement après 48 h (nettoyage de nuit). Normal si tu abandonnes une inscription en test.
- **Notifications** : Expo Go ne reçoit plus de notifications (depuis Expo SDK 53). Pendant tes tests dans Expo Go, le défi s'affiche dès que tu ouvres l'app, et un bandeau te le rappelle. Les vraies notifications se testent avec un « development build » (section 8).
- **Abonnements** : le Test Store ne débite jamais d'argent.
- **Défis** : un correcteur automatique refuse les mots interdits (alcool, nudité, danger, lieux publics, inconnus…), mais il ne remplace pas une relecture humaine : relis-les, surtout Extreme, avant la publication. Les défis écrits par l'admin passent par le même genre de contrôle automatique, qui ne remplace pas non plus une vraie modération : les boutons « signaler » et « bloquer » arrivent à l'étape 7.
- **Fin de partie** : après la fin, il reste 10 minutes pour dire si on a réussi un défi accepté juste avant, et pour confirmer ceux des autres. Un défi avec un autre joueur que personne ne confirme ne rapporte rien (c'est la règle de la spec).
- **Tests** : la base a été testée sur un PostgreSQL local qui imite Supabase, et les écrans dans un navigateur avec un faux serveur. Ton test du 14 décembre 2026 (iPhone + navigateur) a confirmé le salon, un défi avec confirmation et les scores. Rien ne remplace d'autres tests sur de vrais téléphones (iPhone et Android).
