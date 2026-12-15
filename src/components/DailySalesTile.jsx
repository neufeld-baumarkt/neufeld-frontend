import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { kassenabrechnungApi } from '../lib/kassenabrechnungApi';
import BranchSalesDialog from './BranchSalesDialog';
import DailySalesEntryDialog from './DailySalesEntryDialog';
import { revenueDeviation, salesDate, salesDay, salesEuro, salesRate } from '../lib/dashboardSales.mjs';

const integers = new Intl.NumberFormat('de-DE');

function adjacentDate(businessDate, days) {
  const date = salesDate(businessDate);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

const arrowClass = 'flex min-h-11 min-w-11 items-center justify-center rounded-lg hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white disabled:opacity-30';

export default function DailySalesTile({ refreshKey = 0 }) {
  const [selectedDate, setSelectedDate] = useState(null);
  const [view, setView] = useState(null);
  const [retry, setRetry] = useState(0);
  const [detail, setDetail] = useState(null);
  const [entryOpen, setEntryOpen] = useState(false);

  useEffect(() => {
    let controller;
    async function refresh() {
      controller?.abort();
      const request = new AbortController();
      controller = request;
      try {
        const data = await kassenabrechnungApi.dailySales(selectedDate, request.signal);
        if (!request.signal.aborted) setView({ selectedDate, data });
      } catch {
        if (!request.signal.aborted) {
          setView(previous => ({
            selectedDate,
            data: previous?.selectedDate === selectedDate ? previous.data : null,
            error: true,
          }));
        }
      }
    }

    refresh();
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener('focus', refresh);
    return () => {
      controller?.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [selectedDate, retry, refreshKey]);

  const current = view?.selectedDate === selectedDate ? view : null;
  const businessDate = selectedDate ?? current?.data?.businessDate;
  const today = view?.data?.today;
  const branches = current?.data?.branches ?? [];
  const expected = branches.filter(({ closedHoliday }) => !closedHoliday);
  const manualEntry = current?.data?.manualEntry;
  const reported = expected.filter(({ metrics }) => metrics?.revenueCents != null);
  const complete = reported.filter(({ metrics }) => metrics.customerCount != null && metrics.averageReceiptCents != null);
  const totalCents = reported.reduce((sum, { metrics }) => sum + metrics.revenueCents, 0);
  const highestRevenueCents = reported.reduce((highest, { metrics }) => Math.max(highest, metrics.revenueCents), 0);
  const comparable = reported.filter(({ previousRevenueCents }) => previousRevenueCents != null);
  const totalRate = revenueDeviation(
    comparable.reduce((sum, { metrics }) => sum + metrics.revenueCents, 0),
    comparable.reduce((sum, { previousRevenueCents }) => sum + previousRevenueCents, 0),
  );
  const comparisonDate = current?.data?.comparisonDate;
  const comparisonLabel = comparisonDate
    ? `Zum Vorjahr · ${salesDay.format(salesDate(comparisonDate))}`
    : 'Zum Vorjahr';

  return (
    <section aria-labelledby="daily-sales-title" className="min-w-0 overflow-hidden rounded-2xl border border-white/20 bg-[#343030] text-white shadow-lg">
      <h2 id="daily-sales-title" className="bg-[#800000] px-3 py-2.5 text-center text-xl font-black">
        Tagesumsätze
      </h2>
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1 px-2 py-1 text-center">
        <button type="button" aria-label="Vorheriger Geschäftstag" className={arrowClass}
          disabled={!businessDate || businessDate <= '0001-01-01'}
          onClick={() => setSelectedDate(adjacentDate(businessDate, -1))}>
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        <div className="text-sm font-bold">
          {businessDate ? <time dateTime={businessDate}>{salesDay.format(salesDate(businessDate))}</time> : 'Geschäftstag'}
        </div>
        <button type="button" aria-label="Nächster Geschäftstag" className={arrowClass}
          disabled={!businessDate || !today || businessDate >= today}
          onClick={() => setSelectedDate(adjacentDate(businessDate, 1))}>
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      </div>

      <div className="px-3 pb-3 sm:px-4">
        {current?.error && (
          <p role="status" className="pb-2 text-sm text-amber-100">
            {current.data ? 'Aktualisierung fehlgeschlagen.' : 'Tagesumsätze konnten nicht geladen werden.'}
            {' '}<button type="button" className="min-h-11 font-bold underline" onClick={() => setRetry(value => value + 1)}>
              Erneut laden
            </button>
          </p>
        )}
        {!current && <p role="status" className="pb-2 text-sm text-white/75">Tagesumsätze werden geladen …</p>}
        {current?.data && (branches.length === 0 ? (
          <p role="status" className="pb-2 text-sm text-white/75">Keine Filialen vorhanden.</p>
        ) : (
          <>
            <p role="status" className="pb-2 text-center text-xs font-semibold text-white/80">
              {expected.length ? `${complete.length} von ${expected.length} Filialen gemeldet` : 'Alle Filialen geschlossen'}
            </p>
            <ul className="divide-y divide-white/15 border-y border-white/15">
              {branches.map(({ id, name, metrics, previousRevenueCents, closedHoliday }) => {
                const sales = closedHoliday ? null : metrics;
                const isLeader = highestRevenueCents > 0 && sales?.revenueCents === highestRevenueCents;
                const rate = sales?.revenueCents != null ? revenueDeviation(sales.revenueCents, previousRevenueCents) : null;
                return (
                  <li key={id} className={`border-l-2 ${isLeader ? '!border-l-amber-300 bg-amber-300/10' : '!border-l-transparent'}`}>
                    <button type="button" aria-haspopup="dialog"
                      onClick={() => setDetail({ branch: { id, name }, businessDate })}
                      className="grid min-h-11 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 px-2 py-2.5 text-left hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white">
                      <span className="min-w-0">
                        <span className="flex items-center gap-1 text-base font-bold leading-tight">
                          <span className="min-w-0 break-words">{name}</span>
                          <ChevronRight size={14} aria-hidden="true" className="shrink-0 text-white/70" />
                        </span>
                        <span className="sr-only">Umsatzdetails öffnen</span>
                        {isLeader && <span className="sr-only">Höchster Umsatz</span>}
                        {sales && (
                          <span className="mt-1 block space-y-0.5 text-xs leading-tight text-white/85">
                            <span className="block">Kundenanzahl {sales.customerCount == null ? '–' : integers.format(sales.customerCount)}</span>
                            <span className="block">Ø-Bon {sales.averageReceiptCents == null ? '–' : salesEuro.format(sales.averageReceiptCents / 100)}</span>
                          </span>
                        )}
                      </span>
                      {sales?.revenueCents != null ? (
                        <span className="text-right tabular-nums">
                          <span className={`block whitespace-nowrap text-lg font-black sm:text-xl ${isLeader ? 'text-amber-200' : ''}`}>
                            {salesEuro.format(sales.revenueCents / 100)}
                          </span>
                          {rate !== null && (
                            <span title={comparisonLabel} className="block text-xs text-white/80">{salesRate.format(rate)} zum Vorjahr</span>
                          )}
                        </span>
                      ) : (
                        <span title={closedHoliday} className={`text-right text-sm font-semibold ${closedHoliday ? 'text-white/75' : 'text-amber-100'}`}>
                          {closedHoliday ? 'Geschlossen · Feiertag' : sales ? 'Umsatz ausstehend' : 'Ausstehend'}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 pt-3 font-black">
              <span>{reported.length === expected.length ? 'Gesamt' : 'Bisher gesamt'}</span>
              <span className="ml-auto text-right tabular-nums">
                <span className="block whitespace-nowrap text-xl">{reported.length ? salesEuro.format(totalCents / 100) : '–'}</span>
                {totalRate !== null && (
                  <span title={comparisonLabel} className="block text-xs font-normal text-white/80">
                    {salesRate.format(totalRate)} zum Vorjahr
                    {comparable.length < expected.length && ` · ${comparable.length} von ${expected.length} Filialen`}
                  </span>
                )}
              </span>
            </div>
          </>
        ))}
        {Boolean(manualEntry?.length) && (
          <button type="button" aria-haspopup="dialog" onClick={() => setEntryOpen(true)}
            className="mt-3 min-h-11 w-full rounded-lg border border-white/25 px-3 text-sm font-bold hover:bg-white/10">
            Tageswerte erfassen
          </button>
        )}
      </div>
      {detail && <BranchSalesDialog {...detail} onClose={() => setDetail(null)} />}
      {entryOpen && Boolean(manualEntry?.length) && (
        <DailySalesEntryDialog businessDate={businessDate} today={today}
          onSaved={() => setRetry(value => value + 1)} onClose={() => setEntryOpen(false)} />
      )}
    </section>
  );
}
