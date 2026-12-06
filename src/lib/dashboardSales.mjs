export const salesEuro = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
export const salesRate = new Intl.NumberFormat('de-DE', { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' });
export const salesDay = new Intl.DateTimeFormat('de-DE', {
  weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC',
});

export function salesDate(value) {
  return new Date(`${value}T00:00:00Z`);
}

export function nextSalesEntryDate(value) {
  const date = salesDate(value);
  if (!Number.isFinite(date.getTime())) return null;
  date.setUTCDate(date.getUTCDate() + (date.getUTCDay() === 6 ? 2 : 1));
  return date.toISOString().slice(0, 10);
}

export function revenueDeviation(revenue, previous) {
  return previous > 0 ? (revenue - previous) / previous : null;
}
