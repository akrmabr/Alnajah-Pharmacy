import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { db, getPharmacyId } from './db';

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string) || 'https://rzbpvlwpfkuxfshhpepv.supabase.co';
const SUPABASE_KEY = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string) || 'sb_publishable_rmhLZWTTsyjGobIGLc2I1Q_FBNSqVMQ';
const TABLES = ['products','batches','sales','sale_items','purchases','purchase_items','customers','suppliers','payments','expenses','returns','stock_movements','settings','audit_logs','stocktakes','stocktake_items'] as const;
type SyncTable = typeof TABLES[number];

let client: SupabaseClient | null = null;
export function cloudClient() {
  if (!SUPABASE_URL || !SUPABASE_KEY) throw new Error('إعدادات الاتصال السحابي غير مكتملة.');
  if (!client) client = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
  return client;
}
export async function cloudSyncOnce() {
  if (!navigator.onLine) return { pushed: 0, pulled: 0, offline: true };
  const supabase = cloudClient();
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) throw new Error('سجّل الدخول إلى الحساب السحابي أولاً.');
  const pharmacyId = getPharmacyId();
  let pushed = 0, pulled = 0;
  for (const tableName of TABLES) {
    const localTable = db.table(tableName);
    const localRows = await localTable.where('pharmacy_id').equals(pharmacyId).toArray();
    const { data: remoteRows, error } = await supabase.from('pharmacy_sync_records')
      .select('record_id,payload,updated_at,deleted_at')
      .eq('pharmacy_id', pharmacyId).eq('table_name', tableName);
    if (error) throw error;
    const remoteById = new Map((remoteRows || []).map((r: any) => [String(r.record_id), r]));
    const toUpload: any[] = [];
    const toApply: any[] = [];
    for (const local of localRows) {
      const remote: any = remoteById.get(String(local.id));
      const localTime = Date.parse(String(local.updated_at || local.created_at || 0)) || 0;
      const remoteTime = remote ? (Date.parse(String(remote.updated_at || 0)) || 0) : 0;
      if (!remote || localTime > remoteTime) {
        toUpload.push({ pharmacy_id: pharmacyId, table_name: tableName, record_id: String(local.id), payload: local, updated_at: local.updated_at || local.created_at || new Date().toISOString(), deleted_at: null });
      } else if (remoteTime > localTime && !remote.deleted_at) {
        toApply.push(remote.payload);
      }
    }
    if (toUpload.length) {
      const { error: uploadError } = await supabase.from('pharmacy_sync_records').upsert(toUpload, { onConflict: 'pharmacy_id,table_name,record_id' });
      if (uploadError) throw uploadError;
      pushed += toUpload.length;
    }
    if (toApply.length) {
      await localTable.bulkPut(toApply);
      pulled += toApply.length;
    }
    const localIds = new Set(localRows.map((r: any) => String(r.id)));
    const missing = (remoteRows || []).filter((r: any) => !localIds.has(String(r.record_id)) && !r.deleted_at);
    if (missing.length) {
      await localTable.bulkPut(missing.map((r: any) => r.payload));
      pulled += missing.length;
    }
  }
  return { pushed, pulled, offline: false };
}
