# Guide de Transfert & Déploiement — Octenium cPanel (Offre Node.js / Passenger)

Ce guide explique pas à pas comment mettre **Jin's Store** en ligne sur votre hébergement **Octenium cPanel (Setup Node.js App / Phusion Passenger)** en gardant toutes vos données Supabase intactes (jeux, packs, émojis, positions, commandes, utilisateurs, avis, bannières, codes promo et images).

---

## 1. Fichiers préparés sur votre PC

Dans `D:\Recharge dz\recharge-app` :
- **`cpanel-deploy.zip`** : Archive propre prête à uploader dans cPanel (`.next` compilé, `server.js`, `public/`, `messages/`, `data/`, `src/i18n/`, `package.json`, `package-lock.json`, `next.config.ts`). *Ne contient aucune clé secrète.*
- **`octenium-backup/`** : Sauvegarde complète de votre base et de vos médias Supabase :
  - `database-backup.json` + `json/*.json` : Export JSON de toutes vos tables
  - `sql/00-schema.sql` + `sql/01-data-restore.sql` : Schéma PostgreSQL + script de restauration des lignes
  - `storage/` : Copie locale de toutes les images du bucket Supabase (`banners`, `games`, `emojis`, `receipts`)
  - `.env.octenium` *(non suivi par Git)* : Vos variables d'environnement prêtes à copier dans cPanel

---

## 2. Étapes dans Octenium cPanel

### Étape A — Uploader et extraire le site
1. Connectez-vous à **Octenium cPanel** → **Gestionnaire de fichiers (File Manager)**.
2. Créez un dossier dédié à la racine de votre compte (hors `public_html`), par exemple : `/home/VOTRE_USER/jins-store`.
3. Cliquez sur **Téléverser (Upload)** et importez **`cpanel-deploy.zip`**.
4. Faites clic droit sur `cpanel-deploy.zip` → **Extract** dans `/home/VOTRE_USER/jins-store`.
5. Vérifiez que `server.js`, `package.json` et `.next` sont directement dans `/home/VOTRE_USER/jins-store` (pas dans un sous-dossier en double).

### Étape B — Configurer l'application Node.js (Passenger)
1. Dans cPanel, ouvrez **Setup Node.js App**.
2. Cliquez sur **Create Application** et remplissez exactement :
   - **Node.js version** : `20.x` ou `22.x` (recommandé `22.x`)
   - **Application mode** : `Production`
   - **Application root** : `jins-store`
   - **Application URL** : votre nom de domaine Octenium (ex: `votredomaine.dz`)
   - **Application startup file** : `server.js`
3. Cliquez sur **Create** puis **Stop App**.

### Étape C — Installer les dépendances Node
1. Sur la même page **Setup Node.js App**, cliquez sur **Run NPM Install**.
   *(Cela installe `next`, `react`, `@supabase/supabase-js`, `next-intl`, etc. compilés pour Linux sur le serveur Octenium.)*

### Étape D — Ajouter les variables d'environnement (`.env`)
Vous avez deux options au choix (l'Option 1 est la plus simple) :
- **Option 1 (Interface cPanel)** : Dans **Setup Node.js App → Environment Variables**, ajoutez toutes les variables de votre fichier local `octenium-backup/.env.octenium`.
- **Option 2 (Fichier)** : Complétez `octenium-backup/.env.octenium`, téléversez-le dans `/home/VOTRE_USER/jins-store/`, puis renommez-le **`.env.local`**.

> ⚠️ **Important :**
> 1. Remplacez `NEXT_PUBLIC_APP_URL` par votre vrai domaine Octenium avec `https://` (ex: `https://votredomaine.dz`) sans `/` à la fin.
> 2. Les 4 clés secrètes Vercel (`SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_EMAILS`, `ADMIN_MASTER_PASSWORD`, `ADMIN_SESSION_SECRET`) sont chiffrées côté Vercel CLI (`[SENSITIVE]`): copiez leurs valeurs depuis **Vercel Dashboard → jins-store-app → Settings → Environment Variables** (icône œil) ou depuis **Supabase Dashboard → Project Settings → API (`service_role`)**.

### Étape E — Démarrer le site
1. Cliquez sur **Start App** (ou **Restart**) dans **Setup Node.js App**.
2. Testez `https://votredomaine.dz/fr` et `https://votredomaine.dz/api/health`.

---

## 3. Configuration des services externes pour votre nouveau domaine

### A. Supabase Auth (Connexion Google)
1. Ouvrez **Supabase Dashboard** → **Authentication** → **URL Configuration**.
2. Mettez à jour **Site URL** : `https://votredomaine.dz`
3. Ajoutez dans **Redirect URLs** :
   - `https://votredomaine.dz/api/auth/callback`
   - `https://votredomaine.dz/**`

### B. Chargily Pay (Paiements CIB / Edahabia)
Si vous utilisez le webhook Chargily dans votre tableau de bord Chargily Pay :
- Mettre l'URL de webhook à : `https://votredomaine.dz/api/payment/webhook`

---

## 4. Commandes utiles pour vos futures mises à jour
- Reconstruire l'archive cPanel depuis votre PC :
  ```powershell
  npm run package:cpanel
  ```
- Re-exporter une sauvegarde complète Supabase + images :
  ```powershell
  node scripts/export-supabase-backup.mjs
  ```
