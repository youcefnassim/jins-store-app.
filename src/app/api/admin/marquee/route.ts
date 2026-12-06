import { NextRequest } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import { adminJson, guardAdminRequest } from '@/lib/supabase/server';
import { CACHE_TAGS } from '@/lib/supabase/serverCatalog';
import { logAdminAction } from '@/lib/supabase/audit';
import { getSiteSetting, saveSiteSetting } from '@/lib/settingsStore';
import { getClientIp } from '@/lib/rateLimit';

const DEFAULT_ITEMS = [
  { id: '1', text: "OFFRE SPECIALE : +10% de diamants bonus sur PUBG Mobile jusqu'à minuit !", type: 'flame' },
  { id: '2', text: 'Paiement Edahabia & CIB bientôt disponible', type: 'shield' },
  { id: '3', text: 'Support client 24/7 sur WhatsApp', type: 'support' },
];

const ALLOWED_TYPES = new Set(['flame', 'shield', 'support', 'promo']);

export async function GET(request: NextRequest) {
  try {
    const guard = await guardAdminRequest(request);
    if (guard.response) return guard.response;

    const items = await getSiteSetting('marquee', DEFAULT_ITEMS);
    return adminJson({ items: Array.isArray(items) ? items : DEFAULT_ITEMS });
  } catch {
    return adminJson({ items: DEFAULT_ITEMS });
  }
}

export async function POST(request: NextRequest) {
  try {
    const guard = await guardAdminRequest(request, {
      requireJson: true,
      rateLimit: { limit: 30, windowMs: 60 * 1000, keyPrefix: 'admin_marquee_mut' },
    });
    if (guard.response) return guard.response;

    const body = await request.json();
    if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 10) {
      return adminJson({ error: 'Liste d’annonces invalide (1 à 10 éléments)' }, 400);
    }

    const sanitizedItems = body.items
      .filter((item: unknown) => item && typeof (item as { text?: unknown }).text === 'string')
      .map((item: { id?: unknown; text: string; type?: unknown }, idx: number) => ({
        id: typeof item.id === 'string' && item.id.trim() ? item.id.trim().slice(0, 40) : String(idx + 1),
        text: item.text.trim().slice(0, 220),
        type:
          typeof item.type === 'string' && ALLOWED_TYPES.has(item.type)
            ? item.type
            : 'flame',
      }))
      .filter((item: { text: string }) => item.text.length > 0);

    if (sanitizedItems.length === 0) {
      return adminJson({ error: 'Aucun texte d’annonce valide fourni' }, 400);
    }

    await saveSiteSetting('marquee', sanitizedItems);

    await logAdminAction({
      adminId: guard.user.id,
      adminEmail: guard.user.email || 'admin',
      action: 'UPDATE_MARQUEE',
      targetType: 'site_settings',
      details: { itemCount: sanitizedItems.length },
      ipAddress: getClientIp(request),
      userAgent: request.headers.get('user-agent'),
    });

    revalidateTag(CACHE_TAGS.settings, 'max');
    revalidatePath('/api/marquee');
    return adminJson({ success: true, items: sanitizedItems });
  } catch (err: unknown) {
    console.error('Admin marquee error:', err);
    return adminJson({ error: 'Erreur interne du serveur' }, 500);
  }
}
