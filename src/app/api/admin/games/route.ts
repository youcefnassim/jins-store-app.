import { NextRequest } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import { adminJson, getSupabaseAdmin, guardAdminRequest } from '@/lib/supabase/server';
import { CACHE_TAGS } from '@/lib/supabase/serverCatalog';
import { getSiteSetting, saveSiteSetting } from '@/lib/settingsStore';
import { logAdminAction } from '@/lib/supabase/audit';
import { getClientIp } from '@/lib/rateLimit';
import {
  isValidUuid,
  parseBoundedInt,
  parseBoundedNumber,
  sanitizeSafeImageUrl,
} from '@/lib/admin/validation';

const SLUG_REGEX = /^[a-z0-9-]{2,80}$/;

function sanitizeEmojiInput(raw: unknown): string {
  if (typeof raw !== 'string') return '🎮';
  const trimmed = raw.trim();
  if (!trimmed) return '🎮';
  if (trimmed.startsWith('https://') || (trimmed.startsWith('/') && !trimmed.startsWith('//'))) {
    return sanitizeSafeImageUrl(trimmed) ?? '🎮';
  }
  return trimmed.slice(0, 24);
}

function sanitizeOptionalPackageEmoji(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('https://') || (trimmed.startsWith('/') && !trimmed.startsWith('//'))) {
    return sanitizeSafeImageUrl(trimmed);
  }
  return trimmed.slice(0, 24);
}

export async function POST(request: NextRequest) {
  try {
    const guard = await guardAdminRequest(request, {
      requireJson: true,
      rateLimit: { limit: 30, windowMs: 60 * 1000, keyPrefix: 'admin_games_mut' },
    });
    if (guard.response) return guard.response;

    const admin = getSupabaseAdmin();
    const body = await request.json();
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : '';
    const slug = typeof body.slug === 'string' ? body.slug.trim().toLowerCase().slice(0, 80) : '';
    const emoji = sanitizeEmojiInput(body.emoji);
    const image_url = sanitizeSafeImageUrl(body.image_url) ?? '';
    const category = typeof body.category === 'string' ? body.category.trim().slice(0, 50) : 'Jeux';
    const sort_order = parseBoundedInt(body.sort_order, -100, 1000) ?? 0;
    const packages = Array.isArray(body.packages) ? body.packages : [];

    if (!name || !SLUG_REGEX.test(slug)) {
      return adminJson(
        { error: 'Nom obligatoire et slug alphanumérique valide requis (a-z, 0-9, -)' },
        400
      );
    }

    const { data: game, error: gameError } = await admin
      .from('games')
      .insert([{ name, slug, emoji, image_url, category, sort_order }])
      .select()
      .single();

    if (gameError) {
      console.error('Game insert error:', gameError);
      return adminJson({ error: 'Échec de la création du jeu' }, 500);
    }

    let schemaMigrationNeeded = false;
    if (packages.length > 0) {
      type NewPkgInput = {
        label: string;
        price: number;
        emoji?: string | null;
        cost_usd?: number;
        provider_code?: string | null;
        active?: boolean;
        popular?: boolean;
      };
      const filteredPkgs = (packages as NewPkgInput[]).filter((pkg) => {
        if (!pkg || typeof pkg.label !== 'string' || !pkg.label.trim()) return false;
        return parseBoundedNumber(pkg.price, 0, 10_000_000) !== null;
      });
      const validPackages = filteredPkgs.map((pkg) => ({
        game_id: game.id,
        label: String(pkg.label).trim().slice(0, 100),
        price: Number(pkg.price),
        cost_usd: parseBoundedNumber(pkg.cost_usd, 0, 100_000) ?? 0,
        provider_code:
          typeof pkg.provider_code === 'string' && pkg.provider_code.trim()
            ? pkg.provider_code.trim().slice(0, 80)
            : null,
        active: pkg.active !== false,
        popular: pkg.popular === true,
      }));
      const pkgEmojis = filteredPkgs.map((pkg) => sanitizeOptionalPackageEmoji(pkg.emoji));

      if (validPackages.length > 0) {
        let insertedRows: Array<{ id: string; label: string }> = [];
        const { data: insertedPrimary, error: pkgError } = await admin
          .from('game_packages')
          .insert(validPackages)
          .select('id, label');
        if (pkgError) {
          const basicPackages = validPackages.map(({ game_id, label, price, active, popular }) => ({
            game_id,
            label,
            price,
            active,
            popular,
          }));
          const retry = await admin
            .from('game_packages')
            .insert(basicPackages)
            .select('id, label');
          if (retry.error) {
            console.error('Package insert error:', retry.error);
          } else {
            schemaMigrationNeeded = true;
            insertedRows = (retry.data || []) as Array<{ id: string; label: string }>;
          }
        } else {
          insertedRows = (insertedPrimary || []) as Array<{ id: string; label: string }>;
        }

        if (insertedRows.length > 0) {
          const [existingEmojiMap, existingOrderMap] = await Promise.all([
            getSiteSetting<Record<string, string>>('package_emojis', {}),
            getSiteSetting<Record<string, number>>('package_order', {}),
          ]);
          const nextEmojiMap = { ...existingEmojiMap };
          const nextOrderMap = { ...existingOrderMap };
          let emojiChanged = false;
          insertedRows.forEach((row, idx) => {
            if (!row.id) return;
            nextOrderMap[row.id] = idx;
            const val = pkgEmojis[idx];
            if (val) {
              nextEmojiMap[row.id] = val;
              emojiChanged = true;
            }
          });
          await Promise.all([
            saveSiteSetting('package_order', nextOrderMap),
            emojiChanged ? saveSiteSetting('package_emojis', nextEmojiMap) : Promise.resolve(),
          ]);
        }
      }
    }

    await logAdminAction({
      adminId: guard.user.id,
      adminEmail: guard.user.email || 'admin',
      action: 'CREATE_GAME',
      targetType: 'games',
      targetId: game.id,
      details: { name, slug, packageCount: packages.length },
      ipAddress: getClientIp(request),
      userAgent: request.headers.get('user-agent'),
    });

    revalidateTag(CACHE_TAGS.catalog, 'max');
    revalidateTag(CACHE_TAGS.settings, 'max');
    revalidatePath('/api/games');
    revalidatePath('/fr');
    revalidatePath('/en');
    revalidatePath('/ar');
    return adminJson({ success: true, game, schemaMigrationNeeded });
  } catch (err: unknown) {
    console.error('Unexpected game POST error:', err);
    return adminJson({ error: 'Erreur interne du serveur' }, 500);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const guard = await guardAdminRequest(request, {
      rateLimit: { limit: 30, windowMs: 60 * 1000, keyPrefix: 'admin_games_mut' },
    });
    if (guard.response) return guard.response;

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!isValidUuid(id)) return adminJson({ error: "ID du jeu invalide." }, 400);

    const admin = getSupabaseAdmin();
    const [{ data: existingGame }, { data: pkgRows }] = await Promise.all([
      admin.from('games').select('name').eq('id', id).single(),
      admin.from('game_packages').select('id').eq('game_id', id),
    ]);

    await admin.from('game_packages').delete().eq('game_id', id);
    const { error } = await admin.from('games').delete().eq('id', id);
    if (error) {
      console.error('Game delete error:', error);
      return adminJson({ error: 'Échec de la suppression du jeu' }, 500);
    }

    const removedIds = (pkgRows || []).map((p) => p.id).filter(Boolean);
    if (removedIds.length > 0) {
      const [existingMap, existingOrderMap] = await Promise.all([
        getSiteSetting<Record<string, string>>('package_emojis', {}),
        getSiteSetting<Record<string, number>>('package_order', {}),
      ]);
      let emojiChanged = false;
      let orderChanged = false;
      const nextMap = { ...existingMap };
      const nextOrderMap = { ...existingOrderMap };
      for (const pkgId of removedIds) {
        if (nextMap[pkgId] !== undefined) {
          delete nextMap[pkgId];
          emojiChanged = true;
        }
        if (nextOrderMap[pkgId] !== undefined) {
          delete nextOrderMap[pkgId];
          orderChanged = true;
        }
      }
      await Promise.all([
        emojiChanged ? saveSiteSetting('package_emojis', nextMap) : Promise.resolve(),
        orderChanged ? saveSiteSetting('package_order', nextOrderMap) : Promise.resolve(),
      ]);
    }

    await logAdminAction({
      adminId: guard.user.id,
      adminEmail: guard.user.email || 'admin',
      action: 'DELETE_GAME',
      targetType: 'games',
      targetId: id,
      details: { name: existingGame?.name || id },
      ipAddress: getClientIp(request),
      userAgent: request.headers.get('user-agent'),
    });

    revalidateTag(CACHE_TAGS.catalog, 'max');
    revalidateTag(CACHE_TAGS.settings, 'max');
    revalidatePath('/api/games');
    revalidatePath('/fr');
    revalidatePath('/en');
    revalidatePath('/ar');
    return adminJson({ success: true });
  } catch (err: unknown) {
    console.error('Unexpected game DELETE error:', err);
    return adminJson({ error: 'Erreur interne du serveur' }, 500);
  }
}

export async function PUT(request: NextRequest) {
  try {
    const guard = await guardAdminRequest(request, {
      requireJson: true,
      rateLimit: { limit: 40, windowMs: 60 * 1000, keyPrefix: 'admin_games_mut' },
    });
    if (guard.response) return guard.response;

    const body = await request.json();
    const id = body.id;
    if (!isValidUuid(id)) return adminJson({ error: "ID du jeu invalide." }, 400);

    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : '';
    const slug = typeof body.slug === 'string' ? body.slug.trim().toLowerCase().slice(0, 80) : '';
    const emoji = sanitizeEmojiInput(body.emoji);
    const image_url = sanitizeSafeImageUrl(body.image_url) ?? '';
    const category = typeof body.category === 'string' ? body.category.trim().slice(0, 50) : 'Jeux';
    const sort_order = parseBoundedInt(body.sort_order, -100, 1000) ?? 0;
    const packages = Array.isArray(body.packages) ? body.packages : [];

    if (!name || !SLUG_REGEX.test(slug)) {
      return adminJson({ error: 'Nom et slug valides requis' }, 400);
    }

    const admin = getSupabaseAdmin();

    const { error: gameError } = await admin
      .from('games')
      .update({ name, slug, emoji, image_url, category, sort_order })
      .eq('id', id);

    if (gameError) {
      console.error('Game update error:', gameError);
      return adminJson({ error: 'Échec de la modification du jeu' }, 500);
    }

    const { data: existingPackages } = await admin
      .from('game_packages')
      .select('id, label, price')
      .eq('game_id', id);

    type RawPkgInput = {
      id?: string;
      label?: string;
      price?: number;
      emoji?: string | null;
      cost_usd?: number;
      provider_code?: string | null;
      active?: boolean;
      popular?: boolean;
    };
    type PackageInput = {
      id?: string;
      game_id: string;
      label: string;
      price: number;
      cost_usd?: number;
      provider_code?: string | null;
      active?: boolean;
      popular?: boolean;
    };
    const filteredIncoming = (packages as RawPkgInput[]).filter((pkg) => {
      if (!pkg || typeof pkg.label !== 'string' || !pkg.label.trim()) return false;
      return parseBoundedNumber(pkg.price, 0, 10_000_000) !== null;
    });
    const incomingPackagesWithEmoji = filteredIncoming.map((pkg, orderIndex) => ({
      row: {
        id: isValidUuid(pkg.id) ? pkg.id : undefined,
        game_id: id,
        label: String(pkg.label).trim().slice(0, 100),
        price: Number(pkg.price),
        cost_usd: parseBoundedNumber(pkg.cost_usd, 0, 100_000) ?? 0,
        provider_code:
          typeof pkg.provider_code === 'string' && pkg.provider_code.trim()
            ? pkg.provider_code.trim().slice(0, 80)
            : null,
        active: pkg.active !== false,
        popular: pkg.popular === true,
      } satisfies PackageInput,
      emoji: sanitizeOptionalPackageEmoji(pkg.emoji),
      orderIndex,
    }));

    const stripExtendedCols = (list: PackageInput[]) =>
      list.map((pkg) => ({
        ...(pkg.id ? { id: pkg.id } : {}),
        game_id: pkg.game_id,
        label: pkg.label,
        price: pkg.price,
        active: pkg.active,
        popular: pkg.popular,
      }));

    const withIdItems = incomingPackagesWithEmoji.filter((item) => Boolean(item.row.id));
    const withoutIdItems = incomingPackagesWithEmoji.filter((item) => !item.row.id);
    const withId = withIdItems.map((item) => item.row);
    const withoutId = withoutIdItems.map((item) => item.row);
    let schemaMigrationNeeded = false;

    if (withId.length > 0) {
      const { error: upsertErr } = await admin
        .from('game_packages')
        .upsert(withId, { onConflict: 'id' });
      if (upsertErr) {
        const retry = await admin
          .from('game_packages')
          .upsert(stripExtendedCols(withId), { onConflict: 'id' });
        if (retry.error) {
          console.error('Package upsert error:', retry.error);
          return adminJson({ error: 'Échec de la mise à jour des forfaits' }, 500);
        }
        schemaMigrationNeeded = true;
      }
    }

    let insertedNewRows: Array<{ id: string; label: string }> = [];
    if (withoutId.length > 0) {
      const { data: insertedPrimary, error: insertPkgError } = await admin
        .from('game_packages')
        .insert(withoutId)
        .select('id, label');
      if (insertPkgError) {
        const retry = await admin
          .from('game_packages')
          .insert(stripExtendedCols(withoutId))
          .select('id, label');
        if (retry.error) {
          console.error('Package insert error:', retry.error);
          return adminJson({ error: "Échec de l'insertion des nouveaux forfaits" }, 500);
        }
        schemaMigrationNeeded = true;
        insertedNewRows = (retry.data || []) as Array<{ id: string; label: string }>;
      } else {
        insertedNewRows = (insertedPrimary || []) as Array<{ id: string; label: string }>;
      }
    }

    const incomingIds = new Set(withId.map((p) => p.id).filter(Boolean));
    const toDelete = (existingPackages || [])
      .filter((ep) => !incomingIds.has(ep.id))
      .map((ep) => ep.id);
    if (toDelete.length > 0) {
      await admin.from('game_packages').delete().in('id', toDelete);
    }

    // Sync per-offer custom emojis / photos and display positions in site_settings
    const [existingPkgEmojiMap, existingPkgOrderMap] = await Promise.all([
      getSiteSetting<Record<string, string>>('package_emojis', {}),
      getSiteSetting<Record<string, number>>('package_order', {}),
    ]);
    const nextPkgEmojiMap = { ...existingPkgEmojiMap };
    const nextPkgOrderMap = { ...existingPkgOrderMap };
    let pkgEmojiMapChanged = false;
    let pkgOrderMapChanged = false;

    for (const item of withIdItems) {
      const pkgId = item.row.id!;
      if (nextPkgOrderMap[pkgId] !== item.orderIndex) {
        nextPkgOrderMap[pkgId] = item.orderIndex;
        pkgOrderMapChanged = true;
      }
      if (item.emoji) {
        if (nextPkgEmojiMap[pkgId] !== item.emoji) {
          nextPkgEmojiMap[pkgId] = item.emoji;
          pkgEmojiMapChanged = true;
        }
      } else if (nextPkgEmojiMap[pkgId] !== undefined) {
        delete nextPkgEmojiMap[pkgId];
        pkgEmojiMapChanged = true;
      }
    }

    insertedNewRows.forEach((row, idx) => {
      if (!row.id) return;
      const meta = withoutIdItems[idx];
      if (meta) {
        nextPkgOrderMap[row.id] = meta.orderIndex;
        pkgOrderMapChanged = true;
        if (meta.emoji) {
          nextPkgEmojiMap[row.id] = meta.emoji;
          pkgEmojiMapChanged = true;
        }
      }
    });

    for (const deletedId of toDelete) {
      if (nextPkgEmojiMap[deletedId] !== undefined) {
        delete nextPkgEmojiMap[deletedId];
        pkgEmojiMapChanged = true;
      }
      if (nextPkgOrderMap[deletedId] !== undefined) {
        delete nextPkgOrderMap[deletedId];
        pkgOrderMapChanged = true;
      }
    }

    await Promise.all([
      pkgEmojiMapChanged ? saveSiteSetting('package_emojis', nextPkgEmojiMap) : Promise.resolve(),
      pkgOrderMapChanged ? saveSiteSetting('package_order', nextPkgOrderMap) : Promise.resolve(),
    ]);

    await logAdminAction({
      adminId: guard.user.id,
      adminEmail: guard.user.email || 'admin',
      action: 'UPDATE_GAME',
      targetType: 'games',
      targetId: id,
      details: { name, slug, packageCount: incomingPackagesWithEmoji.length },
      ipAddress: getClientIp(request),
      userAgent: request.headers.get('user-agent'),
    });

    revalidateTag(CACHE_TAGS.catalog, 'max');
    revalidateTag(CACHE_TAGS.settings, 'max');
    revalidatePath('/api/games');
    revalidatePath('/fr');
    revalidatePath('/en');
    revalidatePath('/ar');
    revalidatePath(`/fr/games/${slug}`);
    revalidatePath(`/en/games/${slug}`);
    revalidatePath(`/ar/games/${slug}`);
    return adminJson({ success: true, schemaMigrationNeeded });
  } catch (err: unknown) {
    console.error('Unexpected game PUT error:', err);
    return adminJson({ error: 'Erreur interne du serveur' }, 500);
  }
}
