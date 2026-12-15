import { useEffect, useRef, useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { salesDate, salesDay, salesEuro } from '../lib/dashboardSales.mjs';
import { dailyReportMismatch, parseMoneyToCents } from '../lib/tagesabschlussV2.mjs';
import { kassenabrechnungApi } from '../lib/kassenabrechnungApi';

const euros = cents => salesEuro.format(cents / 100);
const inputClass = 'min-h-11 rounded-lg border border-black/30 p-2';

function RevenueCorrectionDialog({ entry, onClose, onSaved, onStale }) {
  const dialog = useRef(null);
  const [revenue, setRevenue] = useState(String(entry.values.dailyRevenueCents / 100));
  const [customers, setCustomers] = useState(String(entry.values.customerCount));
  const [receipt, setReceipt] = useState(String(entry.values.averageReceiptCents / 100));
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    dialog.current.showModal();
  }, []);

  async function submit(event) {
    event.preventDefault();
    const values = {
      dailyRevenueCents: parseMoneyToCents(revenue),
      customerCount: /^\d+$/.test(customers.trim()) ? Number(customers) : null,
      averageReceiptCents: parseMoneyToCents(receipt),
    };
    if (!Object.values(values).every(value => Number.isSafeInteger(value) && value >= 0 && value <= 9999999999)) {
      setError('Bitte gib gültige Werte für Tagesumsatz, Kundenanzahl und Ø-Bon ein.');
      return;
    }
    const mismatch = dailyReportMismatch(values);
    if (mismatch) {
      setError(mismatch);
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { difference } = await kassenabrechnungApi.correctDailyRevenue(entry.id, { ...values, reason, revision: entry.revision });
      onSaved(entry.id, difference);
    } catch (failure) {
      if ([401, 403, 409].includes(failure.status)) onStale(failure);
      else setError(failure.message);
    } finally { setBusy(false); }
  }

  return <dialog ref={dialog} onCancel={event => {
    event.preventDefault();
    if (!busy) onClose();
  }} aria-labelledby="daily-revenue-correction-title"
    className="m-auto max-h-[90dvh] w-[min(30rem,calc(100%-2rem))] overflow-auto rounded-2xl bg-white p-5 text-black shadow-xl backdrop:bg-black/70">
    <form onSubmit={submit} className="grid gap-3">
      <h2 id="daily-revenue-correction-title" className="text-xl font-black">Tageswerte korrigieren</h2>
      <p>{entry.branch} · {salesDay.format(salesDate(entry.businessDate))}</p>
      {entry.qlikRevenueCents !== null && <p className="rounded-lg bg-black/5 p-2 text-sm">Importierter Qlik-Umsatz <strong>{euros(entry.qlikRevenueCents)}</strong></p>}
      <fieldset disabled={busy} className="grid gap-3">
        <label className="grid gap-1 font-bold">Tagesumsatz in Euro
          <input required inputMode="decimal" className={inputClass} value={revenue} onChange={event => setRevenue(event.target.value)} />
        </label>
        <label className="grid gap-1 font-bold">Kundenanzahl
          <input required inputMode="numeric" className={inputClass} value={customers} onChange={event => setCustomers(event.target.value)} />
        </label>
        <label className="grid gap-1 font-bold">Ø-Bon in Euro
          <input required inputMode="decimal" className={inputClass} value={receipt} onChange={event => setReceipt(event.target.value)} />
        </label>
        <label className="grid gap-1 font-bold">Begründung
          <textarea required minLength={3} maxLength={500} className={inputClass} value={reason} onChange={event => setReason(event.target.value)} />
        </label>
      </fieldset>
      {error && <p role="alert" className="text-red-800">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" disabled={busy} onClick={onClose} className="min-h-11 rounded-lg border border-black/30 px-3">Abbrechen</button>
        <button type="submit" disabled={busy} className="min-h-11 rounded-lg bg-[#800000] px-3 font-bold text-white disabled:opacity-50">Verbindlich speichern</button>
      </div>
    </form>
  </dialog>;
}

export default function DailyRevenueDifferenceTile({ onCorrection }) {
  const [entries, setEntries] = useState([]);
  const [selected, setSelected] = useState(null);
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let activeRequest;
    let authorized = true;
    async function refresh() {
      if (!authorized) return;
      activeRequest?.abort();
      const request = new AbortController();
      activeRequest = request;
      try {
        const { differences } = await kassenabrechnungApi.dailyRevenueDifferences(request.signal);
        if (!request.signal.aborted) setEntries(differences);
      } catch (failure) {
        if (!request.signal.aborted && [401, 403].includes(failure.status)) {
          authorized = false;
          setEntries([]);
          setSelected(null);
          setNotice('');
        }
      }
    }
    refresh();
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener('focus', refresh);
    return () => {
      activeRequest?.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [reload]);

  function saved(id, difference) {
    setSelected(null);
    setEntries(current => difference
      ? current.map(entry => entry.id === id ? difference : entry)
      : current.filter(entry => entry.id !== id));
    setNotice(difference ? 'Korrektur gespeichert. Eine Qlik-Abweichung ist weiterhin offen.' : 'Korrektur verbindlich gespeichert.');
    setReload(current => current + 1);
    onCorrection();
  }

  function openCurrent(failure) {
    setSelected(null);
    setNotice(failure.status === 409 ? failure.message : '');
    if (failure.status !== 409) setEntries([]);
    setReload(current => current + 1);
  }

  if (!entries.length && !selected && !notice) return null;

  return <>
    <section aria-labelledby="daily-revenue-difference-title" className="w-full max-w-sm rounded-2xl border-2 border-red-400 bg-red-950 p-4 text-white">
      <h2 id="daily-revenue-difference-title" className="mb-3 flex items-center gap-2 text-lg font-black">
        <TriangleAlert size={20} aria-hidden="true" />Umsatzabweichungen
      </h2>
      {notice && <p role="status" className="mb-3 rounded-lg bg-white/10 p-2 text-sm">{notice}</p>}
      {entries.length > 0 && <ul aria-live="polite" className="grid max-h-[28rem] gap-3 overflow-y-auto">
        {entries.map(entry => {
          const entered = entry.values.dailyRevenueCents;
          const qlik = entry.qlikRevenueCents;
          return <li key={entry.id} className="rounded-lg bg-white/10 p-3">
            <strong className="block">{entry.branch} · {salesDay.format(salesDate(entry.businessDate))}</strong>
            <p className="text-sm">Erfasst {euros(entered)}{qlik !== null && <> · Qlik {euros(qlik)}</>}</p>
            {qlik !== null && entered !== qlik && <p className="font-bold">Qlik-Differenz {euros(Math.abs(entered - qlik))}</p>}
            {entry.expectedAverageReceiptCents !== null && <p className="text-sm">
              {entry.values.customerCount === 0 ? 'Tageswerte für 0 Kunden prüfen.' : <>Errechneter Ø-Bon {euros(entry.expectedAverageReceiptCents)} · erfasst {euros(entry.values.averageReceiptCents)}</>}
            </p>}
            <button type="button" onClick={() => { setNotice(''); setSelected(entry); }}
              className="mt-2 min-h-11 rounded-lg bg-white px-3 font-bold text-red-950">Differenz bearbeiten</button>
          </li>;
        })}
      </ul>}
    </section>
    {selected && <RevenueCorrectionDialog entry={selected} onClose={() => setSelected(null)} onSaved={saved} onStale={openCurrent} />}
  </>;
}
