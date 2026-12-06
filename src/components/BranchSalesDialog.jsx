import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { kassenabrechnungApi } from '../lib/kassenabrechnungApi';
import { salesDate, salesDay, salesEuro, salesRate } from '../lib/dashboardSales.mjs';

const periods = { week: 'Woche', month: 'Monat', year: 'Jahr' };
const monthFormat = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const monthName = new Intl.DateTimeFormat('de-DE', { month: 'long', timeZone: 'UTC' });
const dateRange = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeZone: 'UTC' });
const navigationClass = 'grid min-h-11 min-w-11 place-items-center rounded-lg hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white disabled:opacity-30';

function periodLabel(period, startDate, endDate) {
  if (period === 'month') return monthFormat.format(salesDate(startDate));
  if (period === 'year') return startDate.slice(0, 4);
  return dateRange.formatRange(salesDate(startDate), salesDate(endDate));
}

function Comparison({ comparison, comparisonDate, reportedDays }) {
  if (!comparison) return '–';
  return (
    <>
      <span className="font-bold text-white">{salesRate.format(comparison.rate)}</span>
      {comparisonDate && (
        <time dateTime={comparisonDate} className="block text-xs text-white/70">{dateRange.format(salesDate(comparisonDate))}</time>
      )}
      {!comparisonDate && comparison.comparedDays < reportedDays && (
        <span className="block text-xs text-white/70">{comparison.comparedDays} von {reportedDays} Tagen</span>
      )}
    </>
  );
}

export default function BranchSalesDialog({ branch, businessDate, onClose }) {
  const dialogRef = useRef(null);
  const [selection, setSelection] = useState({ businessDate, period: 'week' });
  const [result, setResult] = useState(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog.open) dialog.showModal();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    kassenabrechnungApi.branchSales({ ...selection, branchId: branch.id }, controller.signal)
      .then(data => {
        if (!controller.signal.aborted) setResult({ selection, data });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ selection, error: true });
      });
    return () => controller.abort();
  }, [branch.id, selection]);

  const current = result?.selection === selection ? result : null;
  const data = current?.data;
  const moveTo = date => setSelection(previous => ({ ...previous, businessDate: date }));

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      aria-labelledby="branch-sales-title"
      className="fixed inset-0 m-auto h-fit max-h-[calc(100dvh_-_1.5rem)] w-[calc(100%_-_1rem)] max-w-2xl overflow-y-auto overscroll-contain rounded-2xl border border-white/20 bg-[#343030] p-0 text-white shadow-2xl backdrop:bg-black/65"
    >
      <header className="flex items-center justify-between gap-2 bg-[#800000] py-1 pl-4 pr-2">
        <h2 id="branch-sales-title" className="break-words text-lg font-black">Tagesumsätze · {branch.name}</h2>
        <button type="button" className={navigationClass} aria-label="Umsatzansicht schließen"
          onClick={() => dialogRef.current.close()}>
          <X size={20} aria-hidden="true" />
        </button>
      </header>

      <div className="space-y-3 p-3 sm:p-5">
        <div role="group" aria-label="Zeitraum" className="grid grid-cols-3 gap-1">
          {Object.entries(periods).map(([period, label]) => (
            <button key={period} type="button" aria-pressed={selection.period === period}
              onClick={() => setSelection(previous => previous.period === period ? previous : { ...previous, period })}
              className="min-h-11 rounded-lg border border-white/15 px-1 text-sm font-bold hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white aria-pressed:bg-[#800000]">
              {label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1 text-center">
          <button type="button" className={navigationClass} aria-label="Vorheriger Zeitraum"
            disabled={!data?.previousDate} onClick={() => moveTo(data.previousDate)}>
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <p aria-live="polite" className="text-sm font-bold">
            {data ? periodLabel(selection.period, data.startDate, data.endDate) : periods[selection.period]}
          </p>
          <button type="button" className={navigationClass} aria-label="Nächster Zeitraum"
            disabled={!data?.nextDate} onClick={() => moveTo(data.nextDate)}>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>

        {!current && <p role="status" className="text-sm text-white/80">Filialumsätze werden geladen …</p>}
        {current?.error && (
          <p role="status" className="text-sm text-amber-100">
            Filialumsätze konnten nicht geladen werden.{' '}
            <button type="button" className="min-h-11 font-bold underline" onClick={() => setSelection(previous => ({ ...previous }))}>Erneut laden</button>
          </p>
        )}
        {data && (
          <>
            <table className="w-full table-fixed text-sm tabular-nums">
              <thead className="text-xs text-white/80">
                <tr>
                  <th scope="col" className="w-[29%] py-2 text-left">{selection.period === 'year' ? 'Monat' : 'Tag'}</th>
                  <th scope="col" className="w-[28%] py-2 text-right">Umsatz</th>
                  <th scope="col" className="w-[19%] py-2 text-right">Ø-Bon</th>
                  <th scope="col" className="w-[24%] py-2 text-right">Zum Vorjahr</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/15 border-y border-white/15">
                {data.rows.map(row => (
                  <tr key={row.startDate}>
                    <th scope="row" className="py-2.5 pr-1 text-left font-semibold">
                      {selection.period === 'year' ? monthName.format(salesDate(row.startDate)) : salesDay.format(salesDate(row.startDate))}
                    </th>
                    <td className="break-words py-2.5 text-right font-bold">
                      {row.closedHoliday ? (
                        <span title={row.closedHoliday} className="text-xs font-semibold text-white/75">Geschlossen · Feiertag</span>
                      ) : row.revenueCents === null ? '–' : salesEuro.format(row.revenueCents / 100)}
                    </td>
                    <td className="break-words py-2.5 pl-1 text-right">
                      {row.averageReceiptCents == null ? '–' : salesEuro.format(row.averageReceiptCents / 100)}
                    </td>
                    <td className="py-2.5 pl-1 text-right text-white/65"><Comparison {...row} /></td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row" className="pt-3 pr-1 text-left font-black">{data.throughDate < data.endDate ? 'Bisher gesamt' : 'Gesamt'}</th>
                  <td className="break-words pt-3 text-right font-black">
                    {data.total.revenueCents === null ? '–' : salesEuro.format(data.total.revenueCents / 100)}
                  </td>
                  <td className="break-words pt-3 pl-1 text-right font-black">
                    {data.total.averageReceiptCents == null ? '–' : salesEuro.format(data.total.averageReceiptCents / 100)}
                  </td>
                  <td className="pt-3 pl-1 text-right text-white/65"><Comparison {...data.total} /></td>
                </tr>
              </tfoot>
            </table>
            {data.total.comparison && <p className="text-xs text-white/75">Vorjahresvergleich nach Kalenderwoche und Wochentag.</p>}
            {data.total.averageReceiptCents != null && <p className="text-xs text-white/75">Ø-Bon für den Zeitraum nach Kundenanzahl gewichtet.</p>}
            {data.total.revenueCents === null && <p className="text-sm text-white/75">Für diesen Zeitraum liegen keine Tagesumsätze vor.</p>}
          </>
        )}
      </div>
    </dialog>
  );
}
