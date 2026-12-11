import { db, getPharmacyId } from './db';

const localDate = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export async function dashboardStats() {
  const pharmacyId = getPharmacyId();
  const today = localDate();
  const [sales, purchases, expenses, customers, suppliers, batches] = await Promise.all([
    db.sales.where('pharmacy_id').equals(pharmacyId).toArray(),
    db.purchases.where('pharmacy_id').equals(pharmacyId).toArray(),
    db.expenses.where('pharmacy_id').equals(pharmacyId).toArray(),
    db.customers.where('pharmacy_id').equals(pharmacyId).toArray(),
    db.suppliers.where('pharmacy_id').equals(pharmacyId).toArray(),
    db.batches.where('pharmacy_id').equals(pharmacyId).toArray(),
  ]);
  const todaysSales = sales.filter((sale) => sale.created_at.slice(0, 10) === today && sale.status === 'COMPLETED');
  const todaysPurchases = purchases.filter((purchase) => purchase.date === today && purchase.status === 'POSTED');
  const todaysExpenses = expenses.filter((expense) => expense.date === today);
  return {
    todaySales: todaysSales.reduce((sum, sale) => sum + sale.total, 0),
    todayPurchases: todaysPurchases.reduce((sum, purchase) => sum + purchase.total, 0),
    todayProfit: todaysSales.reduce((sum, sale) => sum + sale.profit, 0) - todaysExpenses.reduce((sum, expense) => sum + expense.amount, 0),
    cashSales: todaysSales.filter((sale) => sale.payment_method === 'Cash').reduce((sum, sale) => sum + sale.paid, 0),
    creditSales: todaysSales.reduce((sum, sale) => sum + sale.remaining, 0),
    expenses: todaysExpenses.reduce((sum, expense) => sum + expense.amount, 0),
    stockValue: batches.reduce((sum, batch) => sum + batch.quantity * batch.purchase_price, 0),
    customerDebts: customers.reduce((sum, customer) => sum + customer.balance, 0),
    supplierDebts: suppliers.reduce((sum, supplier) => sum + supplier.balance, 0),
  };
}

export async function series(days = 30) {
  const pharmacyId = getPharmacyId();
  const safeDays = Math.max(1, Math.min(366, Math.floor(days)));
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - safeDays + 1);
  const map: Record<string, { date: string; sales: number; purchases: number; expenses: number; profit: number }> = {};
  for (let index = 0; index < safeDays; index++) {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    const key = localDate(date);
    map[key] = { date: key, sales: 0, purchases: 0, expenses: 0, profit: 0 };
  }
  const [sales, purchases, expenses] = await Promise.all([
    db.sales.where('pharmacy_id').equals(pharmacyId).toArray(),
    db.purchases.where('pharmacy_id').equals(pharmacyId).toArray(),
    db.expenses.where('pharmacy_id').equals(pharmacyId).toArray(),
  ]);
  for (const sale of sales) {
    if (sale.status !== 'COMPLETED') continue;
    const key = localDate(new Date(sale.created_at));
    if (map[key]) { map[key].sales += sale.total; map[key].profit += sale.profit; }
  }
  for (const purchase of purchases) if (purchase.status === 'POSTED' && map[purchase.date]) map[purchase.date].purchases += purchase.total;
  for (const expense of expenses) if (map[expense.date]) { map[expense.date].expenses += expense.amount; map[expense.date].profit -= expense.amount; }
  return Object.values(map);
}
