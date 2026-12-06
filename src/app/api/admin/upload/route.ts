import { NextRequest } from 'next/server';
import { randomUUID } from 'crypto';
import { adminJson, getSupabaseAdmin, guardAdminRequest } from '@/lib/supabase/server';
import { detectImageMagicType } from '@/lib/admin/validation';
import { logAdminAction } from '@/lib/supabase/audit';
import { getClientIp } from '@/lib/rateLimit';

const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const MAX_BYTES = 5 * 1024 * 1024;

export async function POST(request: NextRequest) {
  try {
    const guard = await guardAdminRequest(request, {
      requireJson: false,
      rateLimit: { limit: 20, windowMs: 60 * 1000, keyPrefix: 'admin_upload' },
    });
    if (guard.response) return guard.response;

    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    const rawFolder = formData.get('folder');
    const folder = rawFolder === 'games' ? 'games' : rawFolder === 'emojis' ? 'emojis' : '';

    if (!file) {
      return adminJson({ error: 'Aucun fichier fourni' }, 400);
    }
    if (!ALLOWED_MIMES.has(file.type)) {
      return adminJson({ error: 'Type de fichier non autorisé (JPEG, PNG, WebP ou GIF)' }, 400);
    }
    if (file.size <= 0 || file.size > MAX_BYTES) {
      return adminJson({ error: 'Taille de fichier invalide (max 5 Mo)' }, 400);
    }

    const buffer = await file.arrayBuffer();
    const magic = detectImageMagicType(new Uint8Array(buffer));
    if (!magic) {
      return adminJson({ error: 'Contenu binaire non reconnu comme une image valide' }, 400);
    }

    const baseName = `${Date.now()}_${randomUUID()}.${magic.ext}`;
    const fileName = folder ? `${folder}/${baseName}` : baseName;

    const admin = getSupabaseAdmin();
    const { error: uploadError } = await admin.storage.from('banners').upload(fileName, buffer, {
      contentType: magic.mime,
      upsert: false,
    });

    if (uploadError) {
      console.error('Storage upload error:', uploadError);
      return adminJson(
        { error: "Erreur de stockage de l'image. Veuillez vérifier la configuration du bucket." },
        500
      );
    }

    const {
      data: { publicUrl },
    } = admin.storage.from('banners').getPublicUrl(fileName);

    await logAdminAction({
      adminId: guard.user.id,
      adminEmail: guard.user.email || 'admin',
      action:
        folder === 'games'
          ? 'UPLOAD_GAME_IMAGE'
          : folder === 'emojis'
          ? 'UPLOAD_GAME_EMOJI'
          : 'UPLOAD_BANNER_IMAGE',
      targetType: 'storage',
      targetId: fileName,
      details: { size: file.size, mime: magic.mime, folder: folder || 'banners' },
      ipAddress: getClientIp(request),
      userAgent: request.headers.get('user-agent'),
    });

    return adminJson({ url: publicUrl });
  } catch (err: unknown) {
    console.error('Unexpected admin upload error:', err);
    return adminJson({ error: 'Erreur interne du serveur' }, 500);
  }
}
