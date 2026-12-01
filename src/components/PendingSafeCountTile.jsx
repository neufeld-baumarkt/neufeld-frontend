import { useEffect, useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { kassenabrechnungApi } from '../lib/kassenabrechnungApi';
import { SAFE_CHECK_LABELS } from '../lib/tagesabschlussV2.mjs';

export default function PendingSafeCountTile({ branch, onAlertsChange }) {
  const [status, setStatus] = useState(null);
  const pending = status?.pending ?? [];
  const safeBags = status?.safeBags ?? [];

  useEffect(() => {
    if (!status) return;
    const tiles = {};
    if (status.pending.length) {
      tiles['safe-checks'] = status.pending.map((check) => `${SAFE_CHECK_LABELS[check] || 'Tresorkontrolle'} fehlt`).join(' · ');
    }
    if (status.safeBags.length) tiles['safe-bag'] = 'SafeBag-Kontrolle offen';
    onAlertsChange?.('safeChecks', tiles);
  }, [status, onAlertsChange]);

  useEffect(() => {
    const connection = new AbortController();
    let retry;
    async function connect() {
      try {
        await kassenabrechnungApi.watchPending(branch, connection.signal, (status) => {
          setStatus({ pending: Array.isArray(status) ? status : (status.pending ?? []), safeBags: status.safeBags ?? [] });
        }, true);
      } catch {
        // Keep the last status while the connection is unavailable.
      }
      if (!connection.signal.aborted) retry = window.setTimeout(connect, 5_000);
    }
    connect();
    return () => {
      connection.abort();
      window.clearTimeout(retry);
    };
  }, [branch]);

  return <>
    {!!pending.length&&<section aria-live="polite" aria-labelledby="pending-safe-count-title" className="w-full min-w-0 max-w-sm overflow-hidden rounded-2xl border border-white/20 bg-[#353232] text-white shadow-xl">
      <header className="flex items-center gap-2 bg-[#800000] px-4 py-3">
        <TriangleAlert size={20} aria-hidden="true"/>
        <h2 id="pending-safe-count-title" className="text-lg font-black">Tresorkontrollen in {branch}</h2>
      </header>
      <div className="p-4">
        <ul className="grid gap-1 text-sm font-bold">
          {pending.map((check) => <li key={check}>{SAFE_CHECK_LABELS[check]} steht aus</li>)}
        </ul>
        <Link to="/tageskasse" className="mt-3 inline-flex min-h-11 items-center rounded-xl bg-white/10 px-3 text-sm font-black hover:bg-white/20">Zur Tageskasse</Link>
      </div>
    </section>}
    {!!safeBags.length&&<section aria-live="polite" aria-labelledby="safe-bag-pending-title" className="w-full min-w-0 max-w-sm overflow-hidden rounded-2xl border border-white/20 bg-[#353232] text-white shadow-xl">
      <header className="flex items-center gap-2 bg-[#800000] px-4 py-3">
        <TriangleAlert size={20} aria-hidden="true"/>
        <h2 id="safe-bag-pending-title" className="text-lg font-black">SafeBag-Kontrolle offen</h2>
      </header>
      <ul className="grid gap-2 p-4">
        {safeBags.map(({ id, businessDate }) => <li key={id}>
          <Link className="block rounded-xl bg-white/10 px-3 py-2 font-bold hover:bg-white/20" to={`/tageskassenabrechnung?safebag=${encodeURIComponent(id)}`}>
            {new Date(`${businessDate}T12:00:00`).toLocaleDateString('de-DE')}
          </Link>
        </li>)}
      </ul>
    </section>}
  </>;
}
