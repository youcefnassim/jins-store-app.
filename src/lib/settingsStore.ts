import fs from 'fs';
import path from 'path';
import { getSupabaseAdmin } from './supabase/server';

const IS_READONLY_RUNTIME = Boolean(process.env.VERCEL);
const SETTINGS_FILE_PATH = path.join(process.cwd(), 'data', 'site_settings.json');
const memoryCache: Record<string, unknown> = {};

function ensureSettingsFile(): Record<string, unknown> {
  if (IS_READONLY_RUNTIME) {
    return memoryCache;
  }
  try {
    const dir = path.dirname(SETTINGS_FILE_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (!fs.existsSync(SETTINGS_FILE_PATH)) {
      fs.writeFileSync(SETTINGS_FILE_PATH, JSON.stringify({}, null, 2), 'utf-8');
      return {};
    }
    const raw = fs.readFileSync(SETTINGS_FILE_PATH, 'utf-8');
    return (JSON.parse(raw) as Record<string, unknown>) || {};
  } catch (e) {
    console.warn('Settings local file unavailable, using in-memory cache:', e);
    return memoryCache;
  }
}

export function readLocalSetting<T>(key: string, defaultValue: T): T {
  const all = ensureSettingsFile();
  return all[key] !== undefined ? (all[key] as T) : defaultValue;
}

export function writeLocalSetting(key: string, value: unknown): void {
  memoryCache[key] = value;
  if (IS_READONLY_RUNTIME) return;
  try {
    const all = ensureSettingsFile();
    all[key] = value;
    fs.writeFileSync(SETTINGS_FILE_PATH, JSON.stringify(all, null, 2), 'utf-8');
  } catch (e) {
    console.warn('Unable to write local settings file:', e);
  }
}

export async function getSiteSettingWithStatus<T>(
  key: string,
  defaultValue: T
): Promise<{ value: T; tableMissing?: boolean }> {
  try {
    const admin = getSupabaseAdmin();
    const { data, error } = await admin
      .from('site_settings')
      .select('value')
      .eq('key', key)
      .maybeSingle();

    if (error) {
      const isMissing =
        error.code === 'PGRST205' ||
        error.code === '42P01' ||
        error.message?.includes('does not exist');
      return { value: readLocalSetting<T>(key, defaultValue), tableMissing: isMissing };
    }

    if (data?.value !== undefined && data?.value !== null) {
      if (typeof data.value === 'string') {
        try {
          const parsed = JSON.parse(data.value) as T;
          writeLocalSetting(key, parsed);
          return { value: parsed };
        } catch {
          return { value: data.value as unknown as T };
        }
      }
      writeLocalSetting(key, data.value);
      return { value: data.value as T };
    }
  } catch (err: unknown) {
    const e = err as { code?: string };
    const isMissing = e?.code === 'PGRST205' || e?.code === '42P01';
    return { value: readLocalSetting<T>(key, defaultValue), tableMissing: isMissing };
  }

  return { value: readLocalSetting<T>(key, defaultValue) };
}

export async function getSiteSetting<T>(key: string, defaultValue: T): Promise<T> {
  const res = await getSiteSettingWithStatus<T>(key, defaultValue);
  return res.value;
}

export async function saveSiteSetting(
  key: string,
  value: unknown
): Promise<{ success: boolean; error?: string; code?: string }> {
  // 1. Update local/in-memory cache
  writeLocalSetting(key, value);

  // 2. Persist to Supabase site_settings
  try {
    const admin = getSupabaseAdmin();
    const { error } = await admin.from('site_settings').upsert({
      key,
      value,
      updated_at: new Date().toISOString(),
    });

    if (error) {
      console.warn(
        `[site_settings] Supabase write failed for "${key}" (${error.code}: ${error.message}).`
      );
      return { success: false, error: error.message, code: error.code };
    }
    return { success: true };
  } catch (err: unknown) {
    const e = err as { message?: string; code?: string };
    console.warn(`[site_settings] Supabase write error:`, e?.message || err);
    return { success: false, error: e?.message || String(err), code: e?.code };
  }
}
