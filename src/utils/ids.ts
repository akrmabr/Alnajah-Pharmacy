export const now = () => new Date().toISOString();
export const uid = (prefix = 'id') => `${prefix}_${crypto.randomUUID()}`;
export const localDate = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};
export const today = () => localDate();
export const money = (value: number, currency = 'ج.س') => `${Number(value || 0).toFixed(2)} ${currency}`;
export const dateDaysFromNow = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return localDate(date);
};
