import { getSupabaseAdmin } from './server';

export interface AuditLogItem {
  id: string;
  admin_id?: string | null;
  admin_email: string;
  action: string;
  target_type: string;
  target_id?: string;
  details?: Record<string, unknown> | string;
  ip_address?: string | null;
  user_agent?: string | null;
  created_at: string;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// In-memory fallback ring buffer of recent logs in case DB table is not yet migrated
const memoryLogs: AuditLogItem[] = [];
const MAX_MEMORY_LOGS = 100;

export async function logAdminAction(params: {
  adminId?: string | null;
  adminEmail: string;
  action: string;
  targetType: string;
  targetId?: string;
  details?: Record<string, unknown> | string;
  ipAddress?: string | null;
  userAgent?: string | null;
}) {
  const safeAdminId =
    params.adminId && UUID_REGEX.test(params.adminId) ? params.adminId : null;
  const safeUserAgent = params.userAgent ? params.userAgent.slice(0, 255) : null;
  const safeIp = params.ipAddress ? params.ipAddress.slice(0, 64) : null;

  const item: AuditLogItem = {
    id: `log_${Date.now()}_${Math.random().toString(36).substring(7)}`,
    admin_id: safeAdminId,
    admin_email: params.adminEmail,
    action: params.action,
    target_type: params.targetType,
    target_id: params.targetId,
    details: params.details,
    ip_address: safeIp,
    user_agent: safeUserAgent,
    created_at: new Date().toISOString(),
  };

  // Add to memory buffer
  memoryLogs.unshift(item);
  if (memoryLogs.length > MAX_MEMORY_LOGS) {
    memoryLogs.pop();
  }

  // Attempt to write to Supabase audit_logs table
  try {
    const admin = getSupabaseAdmin();
    await admin.from('audit_logs').insert([
      {
        admin_id: safeAdminId,
        admin_email: params.adminEmail,
        action: params.action,
        target_type: params.targetType,
        target_id: params.targetId || null,
        details: typeof params.details === 'object' ? params.details : params.details || null,
        ip_address: safeIp,
        user_agent: safeUserAgent,
        created_at: item.created_at,
      },
    ]);
  } catch {
    console.info(`[AUDIT LOG] ${params.adminEmail} (${safeIp || 'unknown'}) | ${params.action} on ${params.targetType}`);
  }
}

export async function getRecentAuditLogs(limit = 50): Promise<AuditLogItem[]> {
  try {
    const admin = getSupabaseAdmin();
    const { data, error } = await admin
      .from('audit_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error || !data || data.length === 0) {
      return memoryLogs.slice(0, limit);
    }

    type RawAuditRow = {
      id: string;
      admin_id?: string | null;
      admin_email: string;
      action: string;
      target_type: string;
      target_id?: string | null;
      details?: Record<string, unknown> | string | null;
      ip_address?: string | null;
      user_agent?: string | null;
      created_at: string;
    };

    return (data as RawAuditRow[]).map((d) => ({
      id: d.id,
      admin_id: d.admin_id ?? null,
      admin_email: d.admin_email,
      action: d.action,
      target_type: d.target_type,
      target_id: d.target_id ?? undefined,
      details:
        typeof d.details === 'string'
          ? (() => {
              try {
                return JSON.parse(d.details);
              } catch {
                return d.details;
              }
            })()
          : (d.details ?? undefined),
      ip_address: d.ip_address ?? null,
      user_agent: d.user_agent ?? null,
      created_at: d.created_at,
    }));
  } catch {
    return memoryLogs.slice(0, limit);
  }
}
