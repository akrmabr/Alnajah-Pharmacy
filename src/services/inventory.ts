import { db, getPharmacyId } from './db';
import type { Batch, Product, StockMovement } from '../types/models';
import { now, uid } from '../utils/ids';
import { audit } from './audit';
import { assertUserArea } from './guards';

const localDate = () => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

export async function productSearch(query: string) {
  const pharmacyId = getPharmacyId();
  const search = query.trim().toLocaleLowerCase();
  const rows = await db.products.where('pharmacy_id').equals(pharmacyId).toArray();
  return rows.filter((product) => product.active && (!search || [product.arabic_name, product.english_name, product.generic_name, product.barcode, product.alternative_barcode, product.sku, product.manufacturer].some((value) => String(value || '').toLocaleLowerCase().includes(search)))).slice(0, 50);
}

export async function availableBatches(productId: string) {
  const pharmacyId = getPharmacyId();
  const rows = await db.batches.where('product_id').equals(productId).toArray();
  const today = localDate();
  return rows.filter((batch) => batch.pharmacy_id === pharmacyId && batch.quantity > 0 && (!batch.expiry_date || batch.expiry_date >= today)).sort((a, b) => (a.expiry_date || '9999').localeCompare(b.expiry_date || '9999'));
}

export async function adjustStock(userId: string, productId: string, batchId: string | undefined, quantityDelta: number, type: StockMovement['type'], notes?: string) {
  await assertUserArea(userId, 'inventory');
  const pharmacyId = getPharmacyId();
  if (!productId || !batchId || !Number.isFinite(quantityDelta) || quantityDelta === 0) throw new Error('بيانات تسوية المخزون غير صالحة');
  await db.transaction('rw', db.batches, db.stock_movements, db.audit_logs, async () => {
    const batch = await db.batches.get(batchId);
    if (!batch || batch.pharmacy_id !== pharmacyId || batch.product_id !== productId) throw new Error('التشغيلة غير موجودة في هذه الصيدلية');
    const before = batch.quantity;
    const after = before + quantityDelta;
    if (after < 0) throw new Error('الكمية غير كافية');
    await db.batches.update(batch.id, { quantity: after, updated_at: now() });
    const movement: StockMovement = { id: uid('move'), pharmacy_id: pharmacyId, created_at: now(), updated_at: now(), product_id: productId, batch_id: batchId, type, quantity: quantityDelta, before_qty: before, after_qty: after, user_id: userId, notes };
    await db.stock_movements.add(movement);
    await audit(userId, 'stock_adjustment', 'stock_movements', movement.id, movement);
  });
}

export async function lowStock() {
  const pharmacyId = getPharmacyId();
  const [products, batches] = await Promise.all([db.products.where('pharmacy_id').equals(pharmacyId).toArray(), db.batches.where('pharmacy_id').equals(pharmacyId).toArray()]);
  return products.filter((product) => batches.filter((batch) => batch.product_id === product.id).reduce((sum, batch) => sum + batch.quantity, 0) <= product.reorder_level);
}

export async function expiryBuckets() {
  const pharmacyId = getPharmacyId();
  const batches = await db.batches.where('pharmacy_id').equals(pharmacyId).toArray();
  const today = new Date(`${localDate()}T00:00:00`);
  const days = (date?: string) => date ? Math.floor((new Date(`${date}T00:00:00`).getTime() - today.getTime()) / 86_400_000) : Number.POSITIVE_INFINITY;
  return {
    expired: batches.filter((batch) => days(batch.expiry_date) < 0),
    d7: batches.filter((batch) => days(batch.expiry_date) >= 0 && days(batch.expiry_date) <= 7),
    d30: batches.filter((batch) => days(batch.expiry_date) > 7 && days(batch.expiry_date) <= 30),
    d60: batches.filter((batch) => days(batch.expiry_date) > 30 && days(batch.expiry_date) <= 60),
    d90: batches.filter((batch) => days(batch.expiry_date) > 60 && days(batch.expiry_date) <= 90),
  };
}

export async function saveProduct(userId: string, input: Partial<Product>) {
  await assertUserArea(userId, 'products');
  const pharmacyId = getPharmacyId();
  const name = String(input.arabic_name || '').trim();
  const product = { updated_at: now(), active: true, tax: 0, reorder_level: 0, purchase_price: 0, selling_price: 0, ...input, pharmacy_id: pharmacyId, arabic_name: name } as Product;
  if (!name) throw new Error('اسم الدواء مطلوب');
  if (![product.selling_price, product.purchase_price, product.tax, product.reorder_level].every(Number.isFinite) || product.selling_price < 0 || product.purchase_price < 0 || product.tax < 0 || product.tax > 100 || product.reorder_level < 0) throw new Error('الأسعار أو الضريبة أو حد إعادة الطلب غير صالحة');
  await db.transaction('rw', db.products, db.audit_logs, async () => {
    const all = await db.products.where('pharmacy_id').equals(pharmacyId).toArray();
    const newBarcodes = [product.barcode, product.alternative_barcode].filter(Boolean);
    const duplicate = all.find((row) => row.id !== product.id && (newBarcodes.some((code) => code === row.barcode || code === row.alternative_barcode) || (product.sku && row.sku === product.sku)));
    if (duplicate) throw new Error('الباركود أو الرمز التعريفي مستخدم لمنتج آخر.');
    if (!product.id) {
      product.id = uid('prod');
      product.created_at = now();
      await db.products.add(product);
      await audit(userId, 'product_creation', 'products', product.id, product);
    } else {
      const existing = await db.products.get(product.id);
      if (!existing || existing.pharmacy_id !== pharmacyId) throw new Error('المنتج غير موجود في هذه الصيدلية');
      await db.products.update(product.id, product);
      await audit(userId, 'product_modification', 'products', product.id, product);
    }
  });
  return product;
}

export async function saveBatch(userId: string, input: Partial<Batch>) {
  await assertUserArea(userId, 'inventory');
  const pharmacyId = getPharmacyId();
  const row = { updated_at: now(), quantity: 0, initial_quantity: 0, purchase_price: 0, selling_price: 0, ...input, pharmacy_id: pharmacyId } as Batch;
  if (!row.product_id || !row.batch_number?.trim()) throw new Error('اختر الدواء وأدخل رقم التشغيلة');
  if (![row.quantity, row.purchase_price, row.selling_price].every(Number.isFinite) || row.quantity < 0 || row.purchase_price < 0 || row.selling_price < 0) throw new Error('بيانات التشغيلة أو الأسعار غير صالحة');
  await db.transaction('rw', db.products, db.batches, db.stock_movements, db.audit_logs, async () => {
    const product = await db.products.get(row.product_id);
    if (!product || product.pharmacy_id !== pharmacyId) throw new Error('الدواء المحدد غير موجود في هذه الصيدلية');
    const duplicate = await db.batches.where('product_id').equals(row.product_id).filter((batch) => batch.pharmacy_id === pharmacyId && batch.batch_number.trim().toLowerCase() === row.batch_number.trim().toLowerCase() && batch.id !== row.id).first();
    if (duplicate) throw new Error('رقم التشغيلة مسجل مسبقاً لهذا الدواء.');
    if (!row.id) {
      row.id = uid('batch');
      row.created_at = now();
      row.initial_quantity = row.quantity;
      await db.batches.add(row);
      if (row.quantity > 0) await db.stock_movements.add({ id: uid('move'), pharmacy_id: pharmacyId, created_at: now(), updated_at: now(), product_id: row.product_id, batch_id: row.id, type: 'adjustment', quantity: row.quantity, before_qty: 0, after_qty: row.quantity, user_id: userId, notes: 'رصيد افتتاحي للتشغيلة' });
    } else {
      const old = await db.batches.get(row.id);
      if (!old || old.pharmacy_id !== pharmacyId || old.product_id !== row.product_id) throw new Error('التشغيلة غير موجودة أو لا تتبع هذا الدواء');
      const delta = row.quantity - old.quantity;
      await db.batches.update(row.id, { ...row, created_at: old.created_at, initial_quantity: old.initial_quantity });
      if (delta !== 0) await db.stock_movements.add({ id: uid('move'), pharmacy_id: pharmacyId, created_at: now(), updated_at: now(), product_id: row.product_id, batch_id: row.id, type: 'adjustment', quantity: delta, before_qty: old.quantity, after_qty: row.quantity, user_id: userId, notes: 'تعديل كمية التشغيلة' });
    }
    await audit(userId, 'batch_save', 'batches', row.id, row);
  });
  return row;
}

export async function setProductActive(userId: string, productId: string, active: boolean) {
  await assertUserArea(userId, 'products');
  const pharmacyId = getPharmacyId();
  await db.transaction('rw', db.products, db.audit_logs, async () => {
    const product = await db.products.get(productId);
    if (!product || product.pharmacy_id !== pharmacyId) throw new Error('المنتج غير موجود في هذه الصيدلية.');
    await db.products.update(productId, { active, updated_at: now() });
    await audit(userId, active ? 'product_activate' : 'product_deactivate', 'products', productId, { active });
  });
}
