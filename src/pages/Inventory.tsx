import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { db } from '../services/db';
import type { User } from '../types/models';
import { adjustStock, saveBatch } from '../services/inventory';
import { now, uid } from '../utils/ids';
import { audit } from '../services/audit';
import { assertUserArea } from '../services/guards';

type PeriodType = 'DAY' | 'MONTH' | 'YEAR';
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };

export default function Inventory({ user }: { user: User }) {
  const products = useLiveQuery(() => db.products.where('pharmacy_id').equals(user.pharmacy_id).toArray(), [user.pharmacy_id]) || [];
  const batches = useLiveQuery(() => db.batches.where('pharmacy_id').equals(user.pharmacy_id).toArray(), [user.pharmacy_id]) || [];
  const [form, setForm] = useState<any>({});
  const [message, setMessage] = useState('');
  const [periodType, setPeriodType] = useState<PeriodType>('MONTH');
  const [periodValue, setPeriodValue] = useState(today().slice(0,7));
  const [activeTake, setActiveTake] = useState<any>(null);
  const [counts, setCounts] = useState<Record<string,string>>({});
  const [busy, setBusy] = useState(false);
  const [takeMessage, setTakeMessage] = useState('');

  const periodLabel = useMemo(() => periodType === 'DAY' ? periodValue : periodType === 'MONTH' ? periodValue : periodValue, [periodType, periodValue]);
  async function add(event: React.FormEvent) {
    event.preventDefault(); setMessage('');
    try { await saveBatch(user.id, { ...form, quantity: Number(form.quantity), purchase_price: Number(form.purchase_price), selling_price: Number(form.selling_price) }); setForm({}); setMessage('تمت إضافة التشغيلة وتسجيل حركة المخزون.'); }
    catch (error: any) { setMessage(error?.message || 'تعذر إضافة التشغيلة.'); }
  }
  async function increase(productId: string, batchId: string) {
    try { await adjustStock(user.id, productId, batchId, 1, 'adjustment', 'تسوية يدوية بإضافة وحدة'); }
    catch (error: any) { setMessage(error?.message || 'تعذر تسوية المخزون.'); }
  }
  async function startStocktake() {
    setTakeMessage('');
    if (!periodValue) { setTakeMessage('حدد فترة الجرد أولاً.'); return; }
    setBusy(true);
    try {
      await assertUserArea(user.id, 'inventory');
      const id = uid('stocktake');
      const stamp = now();
      const lines = batches.map((batch) => ({ id: uid('stocktakeitem'), pharmacy_id: user.pharmacy_id, created_at: stamp, updated_at: stamp, stocktake_id: id, product_id: batch.product_id, batch_id: batch.id, system_quantity: batch.quantity, counted_quantity: null, difference: 0 }));
      await db.transaction('rw', db.stocktakes, db.stocktake_items, async () => {
        await db.stocktakes.add({ id, pharmacy_id: user.pharmacy_id, created_at: stamp, updated_at: stamp, period_type: periodType, period_value: periodValue, status: 'DRAFT', user_id: user.id });
        if (lines.length) await db.stocktake_items.bulkAdd(lines);
      });
      setActiveTake({ id, period_type: periodType, period_value: periodValue, lines });
      setCounts(Object.fromEntries(lines.map((line) => [line.id, String(line.system_quantity)])));
      setTakeMessage('تم إنشاء كشف الجرد. أدخل الكميات الفعلية ثم اعتمد الجرد.');
    } catch (error: any) { setTakeMessage(error?.message || 'تعذر بدء الجرد.'); }
    finally { setBusy(false); }
  }
  async function applyStocktake() {
    if (!activeTake) return;
    const parsed = activeTake.lines.map((line: any) => ({ ...line, counted: counts[line.id] === '' || counts[line.id] == null ? NaN : Number(counts[line.id]) }));
    if (parsed.some((line: any) => !Number.isFinite(line.counted) || line.counted < 0)) { setTakeMessage('أدخل كمية فعلية صحيحة لكل تشغيلة، ولا تترك أي خانة فارغة.'); return; }
    setBusy(true); setTakeMessage('');
    try {
      await assertUserArea(user.id, 'inventory');
      const stamp = now();
      await db.transaction('rw', db.batches, db.stocktakes, db.stocktake_items, db.stock_movements, db.audit_logs, async () => {
        const header = await db.stocktakes.get(activeTake.id);
        if (!header || header.pharmacy_id !== user.pharmacy_id || header.status !== 'DRAFT') throw new Error('كشف الجرد غير متاح أو تم اعتماده مسبقاً.');
        for (const line of parsed) {
          const batch = await db.batches.get(line.batch_id);
          if (!batch || batch.pharmacy_id !== user.pharmacy_id || batch.quantity !== line.system_quantity) throw new Error('تغير رصيد إحدى التشغيلات بعد بدء الجرد. ألغِ الكشف وابدأ جرداً جديداً لضمان دقة النتائج.');
          const difference = line.counted - line.system_quantity;
          await db.stocktake_items.update(line.id, { counted_quantity: line.counted, difference, updated_at: stamp });
          if (difference !== 0) {
            await db.batches.update(batch.id, { quantity: line.counted, updated_at: stamp });
            await db.stock_movements.add({ id: uid('move'), pharmacy_id: user.pharmacy_id, created_at: stamp, updated_at: stamp, product_id: line.product_id, batch_id: line.batch_id, type: 'adjustment', quantity: difference, before_qty: line.system_quantity, after_qty: line.counted, user_id: user.id, notes: `تسوية جرد دوري ${activeTake.period_value} — ${activeTake.period_type}` });
          }
        }
        await db.stocktakes.update(activeTake.id, { status: 'APPLIED', applied_at: stamp, updated_at: stamp });
        await audit(user.id, 'stocktake_applied', 'stocktakes', activeTake.id, { period_type: activeTake.period_type, period_value: activeTake.period_value, lines: parsed.length });
      });
      setTakeMessage('تم اعتماد الجرد وتحديث أرصدة المخزون وتسجيل فروقات الجرد في سجل الحركات.');
      setActiveTake(null); setCounts({});
    } catch (error: any) { setTakeMessage(error?.message || 'تعذر اعتماد الجرد.'); }
    finally { setBusy(false); }
  }
  const differences = activeTake?.lines.filter((line: any) => Number.isFinite(Number(counts[line.id])) && counts[line.id] !== '').reduce((sum: number, line: any) => sum + (Number(counts[line.id]) - line.system_quantity), 0) || 0;
  return <section><h1>المخزون والتشغيلات</h1>
    <form className="card formgrid" onSubmit={add}>
      <select required value={form.product_id || ''} onChange={(event) => setForm({ ...form, product_id: event.target.value })}><option value="">اختر الدواء</option>{products.map((product) => <option key={product.id} value={product.id}>{product.arabic_name}</option>)}</select>
      {['batch_number', 'quantity', 'purchase_price', 'selling_price', 'expiry_date'].map((key) => <input key={key} required={['batch_number', 'quantity', 'purchase_price', 'selling_price'].includes(key)} min={['quantity', 'purchase_price', 'selling_price'].includes(key) ? 0 : undefined} step={['quantity', 'purchase_price', 'selling_price'].includes(key) ? '0.01' : undefined} type={key === 'expiry_date' ? 'date' : ['purchase_price', 'selling_price', 'quantity'].includes(key) ? 'number' : 'text'} value={form[key] ?? ''} onChange={(event) => setForm({ ...form, [key]: event.target.value })} placeholder={{ batch_number: 'رقم التشغيلة', quantity: 'الكمية', purchase_price: 'سعر الشراء', selling_price: 'سعر البيع', expiry_date: 'تاريخ الصلاحية' }[key]} />)}
      <button disabled={!products.length}>إضافة تشغيلة</button>
    </form>
    {message && <div className="alert">{message}</div>}
    <div className="card"><h3>الجرد الدوري</h3><p>اختر فترة الجرد، ثم أدخل الكمية الفعلية لكل تشغيلة. لن تتغير أرصدة المخزون إلا بعد اعتماد الجرد.</p>
      <div className="formgrid">
        <select value={periodType} disabled={!!activeTake} onChange={(e) => { const t=e.target.value as PeriodType; setPeriodType(t); setPeriodValue(t==='DAY'?today():t==='MONTH'?today().slice(0,7):today().slice(0,4)); }}>
          <option value="DAY">جرد يومي</option><option value="MONTH">جرد شهري</option><option value="YEAR">جرد سنوي</option>
        </select>
        <input type={periodType==='DAY'?'date':periodType==='MONTH'?'month':'number'} min={periodType==='YEAR'?2000:undefined} max={periodType==='YEAR'?2100:undefined} value={periodValue} disabled={!!activeTake} onChange={(e)=>setPeriodValue(e.target.value)} />
        {!activeTake && <button type="button" onClick={startStocktake} disabled={busy || !batches.length}>{busy?'جارٍ التجهيز...':'بدء الجرد'}</button>}
      </div>
      {takeMessage && <div className="alert">{takeMessage}</div>}
      {activeTake && <><h4>كشف الجرد — {activeTake.period_value}</h4><p>عدد التشغيلات: {activeTake.lines.length} | صافي فرق الكميات المدخلة: {differences}</p>
        <div className="table-wrap"><table><thead><tr><th>المنتج</th><th>التشغيلة</th><th>رصيد النظام</th><th>الكمية الفعلية</th><th>الفرق</th></tr></thead><tbody>
          {activeTake.lines.map((line:any)=>{const batch=batches.find((b)=>b.id===line.batch_id); const product=products.find((p)=>p.id===line.product_id); const value=counts[line.id]??''; const diff=value===''?0:Number(value)-line.system_quantity; return <tr key={line.id}><td>{product?.arabic_name||'منتج غير معروف'}</td><td>{batch?.batch_number||'—'}</td><td>{line.system_quantity}</td><td><input aria-label="الكمية الفعلية" type="number" min="0" step="0.01" value={value} onChange={(e)=>setCounts((old)=>({...old,[line.id]:e.target.value}))}/></td><td>{diff>0?'+':''}{diff}</td></tr>;})}
        </tbody></table></div>
        <button type="button" onClick={applyStocktake} disabled={busy || !activeTake.lines.length}>{busy?'جارٍ الاعتماد...':'اعتماد الجرد وتحديث المخزون'}</button>
        <button type="button" className="ghost" disabled={busy} onClick={()=>{setActiveTake(null);setCounts({});setTakeMessage('تم إغلاق شاشة الجرد. كشف المسودة محفوظ ولم يتم تطبيقه.');}}>إغلاق دون اعتماد</button>
      </>}
    </div>
    <div className="card"><h3>أرصدة التشغيلات</h3><table><thead><tr><th>المنتج</th><th>التشغيلة</th><th>الكمية</th><th>الصلاحية</th><th>تسوية</th></tr></thead><tbody>
      {batches.map((batch) => <tr key={batch.id}><td>{products.find((product) => product.id === batch.product_id)?.arabic_name}</td><td>{batch.batch_number}</td><td>{batch.quantity}</td><td>{batch.expiry_date}</td><td><button onClick={() => increase(batch.product_id, batch.id)}>+1</button></td></tr>)}
    </tbody></table>{!batches.length && <p className="empty">لا توجد تشغيلات بعد.</p>}</div>
  </section>;
}
