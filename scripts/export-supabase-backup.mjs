import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';

const __filename = fileURLToPath(import.meta.url);
const APP_DIR = path.resolve(path.dirname(__filename), '..');
const BACKUP_DIR = path.join(APP_DIR, 'octenium-backup');
const JSON_DIR = path.join(BACKUP_DIR, 'json');
const SQL_DIR = path.join(BACKUP_DIR, 'sql');
const SQL_ORIG_DIR = path.join(SQL_DIR, 'migrations');
const STORAGE_DIR = path.join(BACKUP_DIR, 'storage');

const TABLES = [
  { name: 'profiles', conflictKey: 'id', jsonbCols: new Set() },
  { name: 'games', conflictKey: 'id', jsonbCols: new Set() },
  { name: 'game_packages', conflictKey: 'id', jsonbCols: new Set() },
  { name: 'promo_codes', conflictKey: 'id', jsonbCols: new Set() },
  { name: 'reviews', conflictKey: 'id', jsonbCols: new Set() },
  { name: 'banners', conflictKey: 'id', jsonbCols: new Set() },
  { name: 'site_settings', conflictKey: 'key', jsonbCols: new Set(['value']) },
  { name: 'saved_accounts', conflictKey: 'id', jsonbCols: new Set() },
  { name: 'orders', conflictKey: 'id', jsonbCols: new Set() },
  { name: 'audit_logs', conflictKey: 'id', jsonbCols: new Set(['details']) },
];

const SCHEMA_ORDER = [
  'supabase-setup-complet.sql',
  'supabase-migration-v2.sql',
  'supabase-migration-v3.sql',
  'supabase-security-fix.sql',
  'supabase-site-settings.sql',
  'supabase-audit-logs.sql',
  'supabase-admin-hardening.sql',
];

const OCTENIUM_ENV_KEYS = [
  'NEXT_PUBLIC_APP_URL',
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'ADMIN_EMAILS',
  'ADMIN_MASTER_PASSWORD',
  'ADMIN_SESSION_SECRET',
  'CHARGILY_API_KEY',
  'CHARGILY_APP_SECRET',
  'CHARGILY_MODE',
  'TOPUP_PROVIDER',
  'MOOGOLD_USER_ID',
  'MOOGOLD_PARTNER_ID',
  'MOOGOLD_SECRET_KEY',
  'MOOGOLD_BASE_URL',
  'NEXT_PUBLIC_IMGBB_API_KEY',
];

const PLACEHOLDER_VALUES = new Set(['[SENSITIVE]', 'undefined', 'null']);

function parseEnvFile(filePath) {
  const vars = {};
  if (!fs.existsSync(filePath)) return vars;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    val = val.replace(/\\r\\n/g, '').trim();
    if (!val || PLACEHOLDER_VALUES.has(val)) continue;
    vars[key] = val;
  }
  return vars;
}

function loadMergedEnv(cliEnvPath) {
  const candidates = [
    ...(cliEnvPath ? [path.resolve(APP_DIR, cliEnvPath)] : []),
    path.join(APP_DIR, '.env.production.local'),
    path.join(APP_DIR, '.env'),
    path.join(APP_DIR, '.env.local'),
  ];
  const merged = {};
  for (const file of candidates) {
    Object.assign(merged, parseEnvFile(file));
  }
  for (const [k, v] of Object.entries(merged)) {
    if (!process.env[k] && v) {
      process.env[k] = v;
    }
  }
  return Object.fromEntries(
    OCTENIUM_ENV_KEYS.map((k) => [k, process.env[k] || merged[k] || ''])
  );
}

function escapeSqlValue(value, isJsonb = false) {
  if (value === null || value === undefined) return 'NULL';
  if (isJsonb) {
    const rawJson = JSON.stringify(value).replace(/'/g, "''");
    return `'${rawJson}'::jsonb`;
  }
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : 'NULL';
  }
  if (typeof value === 'object') {
    const rawJson = JSON.stringify(value).replace(/'/g, "''");
    return `'${rawJson}'::jsonb`;
  }
  const str = String(value).replace(/\0/g, '').replace(/'/g, "''");
  return `'${str}'`;
}

async function fetchAllRows(supabase, tableName) {
  const rows = [];
  const pageSize = 1000;
  let offset = 0;

  while (true) {
    const { data, error } = await supabase
      .from(tableName)
      .select('*')
      .range(offset, offset + pageSize - 1);

    if (error) {
      return { rows, error: `${error.code || ''} ${error.message}`.trim() };
    }
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < pageSize) break;
    offset += pageSize;
  }
  return { rows, error: null };
}

async function listBucketFiles(supabase, bucket, prefix = '') {
  const files = [];
  let offset = 0;
  const limit = 100;

  while (true) {
    const { data, error } = await supabase.storage.from(bucket).list(prefix, {
      limit,
      offset,
      sortBy: { column: 'name', order: 'asc' },
    });
    if (error || !Array.isArray(data) || data.length === 0) break;

    for (const item of data) {
      if (!item?.name || item.name === '.emptyFolderPlaceholder') continue;
      const fullPath = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.id === null) {
        const nested = await listBucketFiles(supabase, bucket, fullPath);
        files.push(...nested);
      } else {
        files.push({ path: fullPath, size: item.metadata?.size ?? null });
      }
    }

    if (data.length < limit) break;
    offset += limit;
  }

  return files;
}

function collectHttpMediaUrls(databaseDump) {
  const urls = new Set();
  const scanValue = (val) => {
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (trimmed.startsWith('https://') && (
        trimmed.includes('/storage/v1/object/') ||
        /\.(png|jpe?g|webp|gif|svg)(\?|$)/i.test(trimmed)
      )) {
        urls.add(trimmed);
      }
      return;
    }
    if (Array.isArray(val)) {
      val.forEach(scanValue);
    } else if (val && typeof val === 'object') {
      Object.values(val).forEach(scanValue);
    }
  };
  Object.values(databaseDump).forEach(scanValue);
  return Array.from(urls);
}

async function main() {
  const args = process.argv.slice(2);
  const envArgIdx = args.indexOf('--env');
  const cliEnvPath = envArgIdx >= 0 ? args[envArgIdx + 1] : null;
  const envMap = loadMergedEnv(cliEnvPath);

  const supabaseUrl = envMap.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = envMap.SUPABASE_SERVICE_ROLE_KEY;
  const anonKey = envMap.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || (!serviceKey && !anonKey)) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL and a Supabase key are required to export backup.');
  }

  const keyToUse = serviceKey || anonKey;
  console.log(`[Backup] Connecting to Supabase using ${serviceKey ? 'SERVICE_ROLE' : 'ANON'} key...`);
  const supabase = createClient(supabaseUrl, keyToUse, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  fs.mkdirSync(JSON_DIR, { recursive: true });
  fs.mkdirSync(SQL_ORIG_DIR, { recursive: true });
  fs.mkdirSync(STORAGE_DIR, { recursive: true });

  // 1. Copy SQL migrations and build unified 00-schema.sql
  let schemaSql = '-- Jin\'s Store Consolidated Schema Backup\n-- Generated ' + new Date().toISOString() + '\n\n';
  for (const file of fs.readdirSync(APP_DIR).filter((f) => f.startsWith('supabase-') && f.endsWith('.sql'))) {
    fs.copyFileSync(path.join(APP_DIR, file), path.join(SQL_ORIG_DIR, file));
  }
  for (const file of SCHEMA_ORDER) {
    const p = path.join(APP_DIR, file);
    if (fs.existsSync(p)) {
      schemaSql += `-- >>> BEGIN ${file} <<<\n` + fs.readFileSync(p, 'utf8') + `\n-- >>> END ${file} <<<\n\n`;
    }
  }
  fs.writeFileSync(path.join(SQL_DIR, '00-schema.sql'), schemaSql, 'utf8');

  // 2. Export all tables to JSON + generate 01-data-restore.sql
  const databaseDump = {};
  const summary = {};
  let restoreSql =
    '-- Jin\'s Store PostgreSQL Data Restore Script\n' +
    `-- Generated ${new Date().toISOString()} (${serviceKey ? 'Full service_role export' : 'Anon key export'})\n` +
    'BEGIN;\n\n';

  for (const table of TABLES) {
    const { rows, error } = await fetchAllRows(supabase, table.name);
    databaseDump[table.name] = rows;
    summary[table.name] = { count: rows.length, error: error || undefined };

    fs.writeFileSync(path.join(JSON_DIR, `${table.name}.json`), JSON.stringify(rows, null, 2), 'utf8');

    if (error) {
      console.log(`  - ${table.name}: SKIPPED/ERR (${error})`);
      restoreSql += `-- Table ${table.name}: export skipped (${error})\n\n`;
      continue;
    }

    console.log(`  - ${table.name}: ${rows.length} rows`);
    restoreSql += `-- Table: ${table.name} (${rows.length} rows)\n`;
    for (const row of rows) {
      const cols = Object.keys(row);
      if (cols.length === 0) continue;
      const colList = cols.map((c) => `"${c}"`).join(', ');
      const valList = cols.map((c) => escapeSqlValue(row[c], table.jsonbCols.has(c))).join(', ');
      const updates = cols
        .filter((c) => c !== table.conflictKey)
        .map((c) => `"${c}" = EXCLUDED."${c}"`)
        .join(', ');
      restoreSql +=
        `INSERT INTO public.${table.name} (${colList}) VALUES (${valList}) ` +
        (updates
          ? `ON CONFLICT ("${table.conflictKey}") DO UPDATE SET ${updates};\n`
          : `ON CONFLICT ("${table.conflictKey}") DO NOTHING;\n`);
    }
    restoreSql += '\n';
  }

  restoreSql += 'COMMIT;\n';
  fs.writeFileSync(path.join(SQL_DIR, '01-data-restore.sql'), restoreSql, 'utf8');
  fs.writeFileSync(
    path.join(BACKUP_DIR, 'database-backup.json'),
    JSON.stringify({ exportedAt: new Date().toISOString(), summary, tables: databaseDump }, null, 2),
    'utf8'
  );

  // 3. Export Storage buckets + all referenced media URLs from exported database rows
  const storageManifest = {};
  for (const bucket of ['banners', 'receipts']) {
    const files = await listBucketFiles(supabase, bucket);
    let downloaded = 0;
    const savedPaths = [];
    for (const f of files) {
      const { data: blob, error } = await supabase.storage.from(bucket).download(f.path);
      if (error || !blob) continue;
      const targetPath = path.join(STORAGE_DIR, bucket, ...f.path.split('/'));
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      fs.writeFileSync(targetPath, Buffer.from(await blob.arrayBuffer()));
      downloaded += 1;
      savedPaths.push(f.path);
    }
    storageManifest[bucket] = { listed: files.length, downloaded, files: savedPaths };
    console.log(`  - storage/${bucket}: ${downloaded}/${files.length} files via bucket API`);
  }

  // Fallback/complete pass: download every HTTP image/media URL referenced inside DB rows
  const referencedUrls = collectHttpMediaUrls(databaseDump);
  let mediaDownloaded = 0;
  const mediaFiles = [];
  for (const mediaUrl of referencedUrls) {
    try {
      const u = new URL(mediaUrl);
      const storageMatch = u.pathname.match(/\/storage\/v1\/object\/(?:public|sign)\/([^/]+)\/(.+)$/);
      const relParts = storageMatch
        ? [storageMatch[1], ...decodeURIComponent(storageMatch[2]).split('/')]
        : ['external', u.hostname, ...u.pathname.split('/').filter(Boolean)];
      const destPath = path.join(STORAGE_DIR, ...relParts);
      if (fs.existsSync(destPath)) {
        mediaDownloaded += 1;
        mediaFiles.push(relParts.join('/'));
        continue;
      }
      const res = await fetch(mediaUrl);
      if (!res.ok) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      fs.writeFileSync(destPath, buf);
      mediaDownloaded += 1;
      mediaFiles.push(relParts.join('/'));
    } catch {
      // skip invalid URLs cleanly
    }
  }
  storageManifest.referencedMedia = {
    totalUrls: referencedUrls.length,
    downloaded: mediaDownloaded,
    files: mediaFiles,
  };
  console.log(`  - referenced media URLs: ${mediaDownloaded}/${referencedUrls.length} files downloaded`);

  fs.writeFileSync(
    path.join(BACKUP_DIR, 'storage-manifest.json'),
    JSON.stringify(storageManifest, null, 2),
    'utf8'
  );

  // 4. Write ready-to-use .env.octenium (strictly local / gitignored; never printed to console)
  const envLines = [
    '# Variables d\'environnement pour Octenium cPanel (Setup Node.js App > Environment Variables)',
    '# Ou uploadez ce fichier en tant que .env.local dans le dossier de l\'application.',
    '',
    '# IMPORTANT : Remplacez par votre vrai domaine Octenium (avec https://, sans / final)',
    'NEXT_PUBLIC_APP_URL=https://VOTRE-DOMAINE-OCTENIUM.dz',
    '',
  ];
  for (const key of OCTENIUM_ENV_KEYS) {
    if (key === 'NEXT_PUBLIC_APP_URL') continue;
    const val = envMap[key] || '';
    if (!val && ['SUPABASE_SERVICE_ROLE_KEY', 'ADMIN_EMAILS', 'ADMIN_MASTER_PASSWORD', 'ADMIN_SESSION_SECRET'].includes(key)) {
      envLines.push(`# À copier depuis Vercel Dashboard (jins-store-app > Settings > Environment Variables) ou Supabase API :`);
      envLines.push(`${key}=REMPLIR_DEPUIS_VERCEL`);
    } else {
      envLines.push(`${key}=${val}`);
    }
  }
  fs.writeFileSync(path.join(BACKUP_DIR, '.env.octenium'), envLines.join('\n') + '\n', 'utf8');

  console.log('[Backup] Complete -> octenium-backup/');
}

main().catch((err) => {
  console.error('[Backup] Failed:', err.message || err);
  process.exit(1);
});
