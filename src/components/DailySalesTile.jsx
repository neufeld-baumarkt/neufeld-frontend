import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { kassenabrechnungApi } from '../lib/kassenabrechnungApi';

const euros = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const integers = new Intl.NumberFormat('de-DE');
const dates = new Intl.DateTimeFormat('de-DE', {
  weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC',
});

function adjacentDate(businessDate, days) {
  const date = new Date(`${businessDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

const arrowClass = 'flex min-h-11 min-w-11 items-center justify-center rounded-lg hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white disabled:opacity-30';

export default function DailySalesTile() {
  const [selectedDate, setSelectedDate] = useState(null);
  const [view, setView] = useState(null);
  const [retry, setRetry] = useState(0);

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
  }, [selectedDate, retry]);

  const current = view?.selectedDate === selectedDate ? view : null;
  const businessDate = selectedDate ?? current?.data?.businessDate;
  const today = view?.data?.today;
  const branches = current?.data?.branches ?? [];
  const reported = branches.filter(({ metrics }) => metrics !== null);
  const totalCents = reported.reduce((sum, { metrics }) => sum + metrics.revenueCents, 0);
  const highestRevenueCents = reported.reduce((highest, { metrics }) => Math.max(highest, metrics.revenueCents), 0);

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
          {businessDate ? <time dateTime={businessDate}>{dates.format(new Date(`${businessDate}T00:00:00Z`))}</time> : 'Geschäftstag'}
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
              {reported.length} von {branches.length} Filialen gemeldet
            </p>
            <ul className="divide-y divide-white/15 border-y border-white/15">
              {branches.map(({ id, name, metrics }) => {
                const isLeader = highestRevenueCents > 0 && metrics?.revenueCents === highestRevenueCents;
                return (
                  <li key={id} className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 border-l-2 px-2 py-2.5 ${isLeader ? '!border-l-amber-300 bg-amber-300/10' : '!border-l-transparent'}`}>
                    <div className="min-w-0">
                      <h3 className="break-words text-base font-bold leading-tight">{name}</h3>
                      {isLeader && <p className="mt-0.5 text-xs font-semibold text-amber-200">Höchster Umsatz</p>}
                      {metrics && (
                        <dl className="mt-1 space-y-0.5 text-xs leading-tight text-white/85">
                          <div><dt className="inline">Kundenanzahl</dt>{' '}<dd className="inline tabular-nums">{integers.format(metrics.customerCount)}</dd></div>
                          <div><dt className="inline">Ø-Bon</dt>{' '}<dd className="inline tabular-nums">{euros.format(metrics.averageReceiptCents / 100)}</dd></div>
                        </dl>
                      )}
                    </div>
                    {metrics ? (
                      <p className={`whitespace-nowrap text-right text-lg font-black tabular-nums sm:text-xl ${isLeader ? 'text-amber-200' : ''}`}>
                        {euros.format(metrics.revenueCents / 100)}
                      </p>
                    ) : <p className="text-right text-sm font-semibold text-amber-100">Ausstehend</p>}
                  </li>
                );
              })}
            </ul>
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 pt-3 font-black">
              <span>{reported.length === branches.length ? 'Gesamt' : 'Bisher gesamt'}</span>
              <span className="ml-auto whitespace-nowrap text-right text-xl tabular-nums">
                {reported.length ? euros.format(totalCents / 100) : '–'}
              </span>
            </div>
          </>
        ))}
      </div>
    </section>
  );
}
