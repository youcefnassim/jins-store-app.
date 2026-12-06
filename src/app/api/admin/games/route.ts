import { NextRequest } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import { adminJson, getSupabaseAdmin, guardAdminRequest } from '@/lib/supabase/server';
import { CACHE_TAGS } from '@/lib/supabase/serverCatalog';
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
        cost_usd?: number;
        provider_code?: string | null;
        active?: boolean;
        popular?: boolean;
      };
      const validPackages = (packages as NewPkgInput[])
        .filter((pkg) => {
          if (!pkg || typeof pkg.label !== 'string' || !pkg.label.trim()) return false;
          return parseBoundedNumber(pkg.price, 0, 10_000_000) !== null;
        })
        .map((pkg) => ({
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

      if (validPackages.length > 0) {
        const { error: pkgError } = await admin.from('game_packages').insert(validPackages);
        if (pkgError) {
          const basicPackages = validPackages.map(({ game_id, label, price, active, popular }) => ({
            game_id,
            label,
            price,
            active,
            popular,
          }));
          const retry = await admin.from('game_packages').insert(basicPackages);
          if (retry.error) {
            console.error('Package insert error:', retry.error);
          } else {
            schemaMigrationNeeded = true;
          }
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
    const { data: existingGame } = await admin.from('games').select('name').eq('id', id).single();

    await admin.from('game_packages').delete().eq('game_id', id);
    const { error } = await admin.from('games').delete().eq('id', id);
    if (error) {
      console.error('Game delete error:', error);
      return adminJson({ error: 'Échec de la suppression du jeu' }, 500);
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
    const incomingPackages: PackageInput[] = (packages as PackageInput[])
      .filter((pkg) => {
        if (!pkg || typeof pkg.label !== 'string' || !pkg.label.trim()) return false;
        return parseBoundedNumber(pkg.price, 0, 10_000_000) !== null;
      })
      .map((pkg) => ({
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

    const withId = incomingPackages.filter((p) => p.id);
    const withoutId = incomingPackages.filter((p) => !p.id);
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

    if (withoutId.length > 0) {
      const { error: insertPkgError } = await admin.from('game_packages').insert(withoutId);
      if (insertPkgError) {
        const retry = await admin
          .from('game_packages')
          .insert(stripExtendedCols(withoutId));
        if (retry.error) {
          console.error('Package insert error:', retry.error);
          return adminJson({ error: "Échec de l'insertion des nouveaux forfaits" }, 500);
        }
        schemaMigrationNeeded = true;
      }
    }

    const incomingIds = new Set(withId.map((p) => p.id).filter(Boolean));
    const toDelete = (existingPackages || [])
      .filter((ep) => !incomingIds.has(ep.id))
      .map((ep) => ep.id);
    if (toDelete.length > 0) {
      await admin.from('game_packages').delete().in('id', toDelete);
    }

    await logAdminAction({
      adminId: guard.user.id,
      adminEmail: guard.user.email || 'admin',
      action: 'UPDATE_GAME',
      targetType: 'games',
      targetId: id,
      details: { name, slug, packageCount: incomingPackages.length },
      ipAddress: getClientIp(request),
      userAgent: request.headers.get('user-agent'),
    });

    revalidateTag(CACHE_TAGS.catalog, 'max');
    revalidatePath('/api/games');
    revalidatePath('/fr');
    revalidatePath('/en');
    revalidatePath('/ar');
    return adminJson({ success: true, schemaMigrationNeeded });
  } catch (err: unknown) {
    console.error('Unexpected game PUT error:', err);
    return adminJson({ error: 'Erreur interne du serveur' }, 500);
  }
}
