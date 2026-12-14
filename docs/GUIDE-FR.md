# Buzzdare — guide pas à pas (étape 1)

Ce guide t'explique, sans jargon, ce que **toi** tu dois faire pour faire tourner l'étape 1 sur ton téléphone. Compte environ **1 h** la première fois. La version technique (en anglais) est dans le [README](../README.md).

> **En bref :** tu installes 3 outils sur ton ordinateur, tu crées la base de données Supabase, tu y installes le schéma avec 4 commandes, tu colles 2 clés dans un fichier `.env`, puis tu scannes un QR code avec ton téléphone.

---

## 1. Installer les outils (une seule fois)

| Outil | Où | À quoi ça sert |
|---|---|---|
| **Node.js** (version « LTS », 22 ou plus) | https://nodejs.org | Fait tourner les outils de développement. |
| **Git** | https://git-scm.com | Télécharge le code depuis ton GitHub et garde l'historique. |
| **Expo Go** | App Store / Google Play, sur ton téléphone | Ouvre l'app pendant le développement, sans passer par les stores. |
| **Un éditeur de code** (conseillé : VS Code) | https://code.visualstudio.com | Pour ouvrir et lire les fichiers. |

Vérifie dans un terminal (Mac : app « Terminal » ; Windows : « PowerShell ») :

```bash
node -v    # doit afficher v22.13 ou plus
git --version
```

## 2. Récupérer le code

```bash
git clone -b step-1-foundation https://github.com/DUXFROX/buzzdare.git
cd buzzdare
npm install
```

`npm install` télécharge les bibliothèques (2 à 5 minutes). Les fois suivantes, tu fais juste `cd buzzdare`.

## 3. Créer la base de données (Supabase)

Supabase, c'est le « serveur » de l'app : les comptes, les profils, les photos et, plus tard, toute la logique du jeu.

1. Crée un compte sur https://supabase.com puis **New project**.
   - Nom : `buzzdare`.
   - **Mot de passe de la base** : choisis-en un solide et **note-le** (gestionnaire de mots de passe). Tu en as besoin juste après.
   - Région : une région européenne (Francfort ou Paris). C'est mieux pour le RGPD et plus rapide depuis la Belgique.
2. Quand le projet est prêt, regarde l'adresse dans ton navigateur : `supabase.com/dashboard/project/`**`abcdefghijklmnopqrst`**. Ces 20 lettres sont la **référence du projet** (« project ref »).
3. Dans le terminal, depuis le dossier `buzzdare` :

```bash
npx supabase login
npx supabase link --project-ref TA_REFERENCE
npx supabase db push --remote
npx supabase functions deploy delete-account
```

- `login` ouvre ton navigateur pour autoriser l'outil.
- `link` te demande le mot de passe de la base.
- `db push` crée les tables, les règles de sécurité et le dossier des photos. Il te demande une confirmation : réponds `y`.
- `functions deploy` installe la fonction qui supprime un compte. Elle aussi demande une confirmation.
- Si `db push` affiche un avertissement sur le « nettoyage de nuit » : dans Supabase, **Integrations → Cron** → active-le, puis colle dans **SQL Editor** la ligne `select cron.schedule(...)` donnée dans l'avertissement.

> **Raccourci :** si tu as connecté Supabase à Claude, dis-moi juste la référence du projet : je peux faire cette section (et la section 4) à ta place.

> **Si une commande bloque :** dans Supabase, ouvre **SQL Editor**, colle tout le fichier `supabase/migrations/20261214000000_foundation.sql` et clique **Run**. Pour la fonction, suis le « Plan B » du README (section 2a).

## 4. Réglages de connexion dans Supabase

Dans le menu **Authentication** :

1. **Sign In / Providers → Email** : laisse activé, mets la longueur minimale du mot de passe à **8**.
2. **Confirm email** : **désactive-le pour l'instant.** Le service d'email gratuit de Supabase n'écrit qu'aux membres de ton équipe Supabase (environ 2 emails par heure). On le réactivera avec un vrai service d'email avant d'inviter tes potes (voir section 8).
3. **URL Configuration** :
   - Site URL : `buzzdare://`
   - Redirect URLs : ajoute `buzzdare://**`, et `exp://**` **seulement tant que tu testes seul dans Expo Go**.

> ⚠️ **Ce projet Supabase est ton projet de développement.** `exp://**` (et l'identifiant Apple d'Expo Go, section 8) servent à tester dans Expo Go, mais ils permettraient à une app Expo Go malveillante de récupérer une connexion. Retire-les avant que d'autres personnes utilisent l'app. Pour la sortie publique (étape 7), on créera un projet Supabase séparé « production » avec des réglages stricts.

Puis **Advisors → Security Advisor** : il ne doit y avoir **aucune erreur**. Quatre avertissements sur des fonctions « security definer » sont normaux : ce sont les seules portes d'entrée de l'app pour écrire en base, et chacune vérifie qui l'appelle.

## 5. Relier l'app à ta base

1. Copie le fichier modèle :
   - Mac : `cp .env.example .env`
   - Windows : `copy .env.example .env`
2. Ouvre `.env` dans ton éditeur et remplis deux lignes. Les valeurs sont dans Supabase, bouton **Connect** en haut (ou Project Settings → API Keys) :

```
EXPO_PUBLIC_SUPABASE_URL=https://TA_REFERENCE.supabase.co
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

La clé « publishable » peut être dans l'app : ce sont les règles de la base qui protègent les données. **Ne mets jamais** la clé « secret » (`sb_secret_...`) ni le mot de passe de la base dans l'app ou sur GitHub. Le fichier `.env` n'est jamais envoyé sur GitHub.

## 6. Lancer l'app sur ton téléphone

```bash
npx expo start
```

- Ton téléphone et ton ordinateur doivent être sur **le même Wi-Fi**.
- iPhone : scanne le QR code avec l'appareil photo. Android : scanne-le depuis l'app Expo Go.
- Wi-Fi d'école ou réseaux différents : `npx expo start --tunnel`.
- Si tu modifies `.env` : arrête avec Ctrl+C, puis `npx expo start --clear`.

Si l'app affiche **« Presque prêt »**, c'est que `.env` est vide ou mal rempli.

## 7. Tester

Suis la liste à cocher : [docs/milestones/01-foundation.md](milestones/01-foundation.md). Elle couvre les règles de sécurité, l'âge, l'inscription, le profil, la langue, la suppression de compte et les vérifications dans Supabase.

> **Astuce test :** si tu entres une date de moins de 18 ans, le téléphone est bloqué (c'est voulu). En développement, un bouton « Réinitialiser (développement uniquement) » permet de le débloquer.

## 8. Plus tard, avant d'inviter tes potes

| À faire | Pourquoi |
|---|---|
| Brancher un service d'email (Resend, Brevo, Postmark…) dans Authentication → Emails → SMTP Settings | Sinon personne d'autre que toi ne reçoit les emails (confirmation, mot de passe oublié). |
| Réactiver **Confirm email** et ajouter `{{ .Token }}` dans les modèles d'email « Confirm signup » et « Reset password » | L'app accepte alors le code à 6 chiffres et le lien. |
| Activer Apple et Google (README, section 5) | Connexion en un geste. Apple est obligatoire sur iPhone dès que Google est proposé. Pour Apple dans Expo Go, ajoute `host.exp.Exponent` aux Client IDs seulement le temps de tes tests en solo. |

## 9. Ce qu'il faut savoir (risques et limites, en toute honnêteté)

- **Âge** : c'est une déclaration (comme toutes les apps 18+). Le serveur re-vérifie la date et supprime aussitôt le compte d'un mineur, mais quelqu'un qui ment sur sa date peut passer. Le blocage du téléphone saute si on réinstalle l'app ; le serveur, lui, refuse toujours les moins de 18 ans.
- **Emails** : sans service d'email à toi, seule ton adresse reçoit les emails Supabase (voir section 8).
- **Apple** : avant la publication (étape 7), il faudra aussi révoquer le jeton Apple quand un compte créé avec Apple est supprimé (règle Apple). C'est noté dans le code.
- **Textes légaux** : ce sont des brouillons. Il faudra les compléter (coordonnées de l'éditeur…), les faire relire, et les mettre en ligne sur une page web (les stores demandent une URL).
- **Supabase gratuit** : un projet inactif pendant une semaine est mis en pause (un clic pour le relancer).
- **Comptes inachevés** : un compte qui n'a jamais créé son profil est supprimé automatiquement après 48 h (nettoyage de nuit). Normal si tu abandonnes une inscription en test.
- **Tests** : la base a été testée sur un PostgreSQL local qui imite Supabase, et les écrans dans un navigateur avec un faux serveur. Rien ne remplace ton test sur de vrais téléphones (iPhone et Android).
