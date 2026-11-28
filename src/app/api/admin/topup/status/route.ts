import { NextRequest } from 'next/server';
import { adminJson, guardAdminRequest } from '@/lib/supabase/server';
import { getActiveTopupProvider } from '@/lib/topup';

export async function GET(request: NextRequest) {
  try {
    const guard = await guardAdminRequest(request);
    if (guard.response) return guard.response;

    const provider = getActiveTopupProvider();
    const balanceInfo = await provider.getBalance();

    return adminJson({
      providerName: provider.name,
      isConfigured: provider.isConfigured(),
      balance: balanceInfo.balance,
      currency: balanceInfo.currency,
      isLive: balanceInfo.isLive,
      error: balanceInfo.error,
    });
  } catch (err: unknown) {
    console.error('Topup status error:', err);
    return adminJson({ error: 'Erreur statut fournisseur' }, 500);
  }
}
