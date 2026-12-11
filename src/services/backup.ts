import { db, getPharmacyId, PHARMACY_ID_KEY } from './db';
import { today } from '../utils/ids';
import { assertUserArea } from './guards';

const tables = ['products', 'batches', 'sales', 'sale_items', 'purchases', 'purchase_items', 'customers', 'suppliers', 'payments', 'expenses', 'returns', 'stock_movements', 'settings', 'users', 'audit_logs'] as const;
type BackupTable = typeof tables[number];

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function exportBackup(userId: string) {
  await assertUserArea(userId, 'backup');
  const pharmacyId = getPharmacyId();
  const payload: any = { version: 1, created_at: new Date().toISOString(), pharmacy_id: pharmacyId, tables: {} };
  for (const table of tables) payload.tables[table] = await (db as any)[table].where('pharmacy_id').equals(pharmacyId).toArray();
  return new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
}

export async function downloadBackup(userId: string) {
  downloadBlob(await exportBackup(userId), `ALNAJAH_BACKUP_${today()}.json`);
}

function validateBackup(data: any) {
  if (!data || data.version !== 1 || !data.tables || typeof data.tables !== 'object' || Array.isArray(data.tables)) throw new Error('ملف النسخة الاحتياطية غير صالح أو غير مدعوم.');
  if (!data.pharmacy_id && Array.isArray(data.tables.settings)) data.pharmacy_id = data.tables.settings.find((row: any) => row?.id === 'settings')?.pharmacy_id;
  if (typeof data.pharmacy_id !== 'string' || !data.pharmacy_id.trim()) throw new Error('تعذر تحديد هوية الصيدلية داخل النسخة الاحتياطية.');
  for (const table of tables) {
    const rows = data.tables[table];
    if (!Array.isArray(rows)) throw new Error(`ملف النسخة الاحتياطية ناقص أو غير صالح: جدول ${table}.`);
    const ids = new Set<string>();
    for (const row of rows) {
      if (!row || typeof row !== 'object' || Array.isArray(row) || typeof row.id !== 'string' || !row.id || row.pharmacy_id !== data.pharmacy_id) throw new Error(`توجد بيانات غير صالحة أو مختلطة بين الصيدليات في جدول ${table}.`);
      if (ids.has(row.id)) throw new Error(`يوجد معرّف مكرر في جدول ${table}.`);
      ids.add(row.id);
    }
  }
  const settings = data.tables.settings.find((row: any) => row.id === 'settings');
  if (!settings) throw new Error('النسخة لا تحتوي على إعدادات الصيدلية الأساسية.');
  const productIds = new Set(data.tables.products.map((row: any) => row.id));
  const batchIds = new Set(data.tables.batches.map((row: any) => row.id));
  const saleIds = new Set(data.tables.sales.map((row: any) => row.id));
  const purchaseIds = new Set(data.tables.purchases.map((row: any) => row.id));
  for (const batch of data.tables.batches) if (!productIds.has(batch.product_id)) throw new Error('النسخة تحتوي على تشغيلة مرتبطة بدواء غير موجود.');
  for (const item of data.tables.sale_items) if (!saleIds.has(item.sale_id) || !productIds.has(item.product_id) || !batchIds.has(item.batch_id)) throw new Error('النسخة تحتوي على تفاصيل بيع غير مترابطة.');
  for (const item of data.tables.purchase_items) if (!purchaseIds.has(item.purchase_id) || !productIds.has(item.product_id) || !batchIds.has(item.batch_id)) throw new Error('النسخة تحتوي على تفاصيل شراء غير مترابطة.');
}

export async function restoreBackup(file: File, userId: string) {
  await assertUserArea(userId, 'backup');
  if (!file || file.size <= 0 || file.size > 100 * 1024 * 1024) throw new Error('حجم ملف النسخة الاحتياطية غير مقبول (الحد الأقصى 100 ميجابايت).');
  let data: any;
  try { data = JSON.parse(await file.text()); }
  catch { throw new Error('ملف النسخة الاحتياطية تالف أو ليس JSON صالحاً.'); }
  validateBackup(data);

  // Keep a downloadable safety copy and rely on IndexedDB's atomic transaction for rollback.
  const safety = await exportBackup(userId);
  await (db.transaction as any)('rw', ...tables.map((table) => (db as any)[table]), async () => {
    for (const table of tables) {
      await (db as any)[table].clear();
      await (db as any)[table].bulkPut(data.tables[table]);
    }
  });
  localStorage.setItem(PHARMACY_ID_KEY, data.pharmacy_id);
  return safety;
}

export async function exportCsv(table: string, userId: string) {
  await assertUserArea(userId, 'backup');
  if (!['products', 'batches', 'sales', 'purchases', 'customers', 'suppliers', 'payments', 'expenses', 'returns'].includes(table)) throw new Error('نوع التصدير غير مسموح.');
  const rows = await (db as any)[table].where('pharmacy_id').equals(getPharmacyId()).toArray();
  if (!rows.length) return new Blob([''], { type: 'text/csv;charset=utf-8' });
  const columns = Object.keys(rows[0]);
  const escape = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;
  const csv = '\uFEFF' + columns.map(escape).join(',') + '\n' + rows.map((row: any) => columns.map((column) => escape(row[column])).join(',')).join('\n');
  return new Blob([csv], { type: 'text/csv;charset=utf-8' });
}

export function downloadSafetyBackup(blob: Blob) {
  downloadBlob(blob, `ALNAJAH_BEFORE_RESTORE_${today()}.json`);
}
