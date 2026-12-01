import { useEffect, useRef, useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { formatEuroFromCents } from '../lib/kasseneinzaehlung.mjs';
import { parseMoneyToCents } from '../lib/tagesabschlussV2.mjs';
import { kassenabrechnungApi } from '../lib/kassenabrechnungApi';

const countLabels = { morning:'Morgenzählung', handover:'Schichtübergabe', evening:'Abendzählung' };

function ResolutionDialog({ entry, onClose }) {
  const dialog = useRef(null);
  const [actual, setActual] = useState('');
  const [target, setTarget] = useState('');
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    dialog.current.showModal();
  }, []);

  async function submit(event) {
    event.preventDefault();
    const actualCents = parseMoneyToCents(actual);
    const targetCents = parseMoneyToCents(target);
    if ((actual.trim() && (actualCents === null || !confirmed)) || (target.trim() && targetCents === null)) {
      setError('Bitte gültige Beträge eingeben und eine neue Istzählung bestätigen.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await kassenabrechnungApi.resolveSafeDifference(entry.id, { actualCents, targetCents, reason, physicalCountConfirmed:confirmed });
      onClose(entry.id);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  function cancel(event) {
    event.preventDefault();
    if (!busy) onClose();
  }

  return <dialog ref={dialog} onCancel={cancel} aria-labelledby="safe-resolution-title" className="m-auto w-[min(30rem,calc(100%-2rem))] rounded-2xl bg-white p-5 text-black shadow-xl backdrop:bg-black/70">
    <form onSubmit={submit} className="grid gap-3">
      <h2 id="safe-resolution-title" className="text-xl font-black">Tresordifferenz klären</h2>
      <p>{entry.branch} · {entry.businessDate} · {countLabels[entry.countType]}</p>
      <label className="grid gap-1 font-bold">Tresor IST
        <input className="min-h-11 rounded-lg border border-black/30 p-2" inputMode="decimal" value={actual} onChange={(event) => { setActual(event.target.value); setConfirmed(false); }} placeholder={formatEuroFromCents(entry.actualCents)}/>
      </label>
      {actual.trim() && <label className="flex items-center gap-2"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)}/> Physische Nachzählung bestätigt</label>}
      <label className="grid gap-1 font-bold">Tresor SOLL laut EuroControl
        <input className="min-h-11 rounded-lg border border-black/30 p-2" inputMode="decimal" value={target} onChange={(event) => setTarget(event.target.value)} placeholder={entry.targetCents == null ? 'Fehlt' : formatEuroFromCents(entry.targetCents)}/>
      </label>
      <p className="text-sm text-black/65">Ein leeres Betragsfeld übernimmt den dokumentierten Wert.</p>
      <label className="grid gap-1 font-bold">Begründung
        <textarea className="rounded-lg border border-black/30 p-2" required minLength={3} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)}/>
      </label>
      {error && <p role="alert" className="text-red-800">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" disabled={busy} onClick={() => onClose()} className="min-h-11 rounded-lg border border-black/30 px-3">Abbrechen</button>
        <button type="submit" disabled={busy} className="min-h-11 rounded-lg bg-[#800000] px-3 font-bold text-white disabled:opacity-50">Klärung speichern</button>
      </div>
    </form>
  </dialog>;
}

export default function SafeDifferenceTile({ onAlertsChange }) {
  const [status, setStatus] = useState(null);
  const [selected, setSelected] = useState(null);
  const differences = status?.differences ?? [];

  useEffect(() => {
    if (status) onAlertsChange?.('differences', status.differences.length ? { 'safe-difference': 'Tresordifferenz offen' } : {});
  }, [status, onAlertsChange]);

  useEffect(() => {
    const connection = new AbortController();
    let retry;
    let requestNumber = 0;
    async function refresh() {
      const current = ++requestNumber;
      try {
        const result = await kassenabrechnungApi.safeDifferences(connection.signal);
        if (current === requestNumber && !connection.signal.aborted) setStatus(result);
      } catch {
        // Keep the active cases visible during temporary connection failures.
      }
    }
    async function connect() {
      try {
        if (await kassenabrechnungApi.watchDifferences(connection.signal, refresh) === false) return;
      } catch {
        // Reconnect after a lost stream.
      }
      if (!connection.signal.aborted) retry = window.setTimeout(connect, 5000);
    }
    connect();
    return () => {
      connection.abort();
      window.clearTimeout(retry);
    };
  }, []);

  function closeResolution(id) {
    setSelected(null);
    if (id) setStatus((current) => ({ ...current, differences:current.differences.filter((entry) => entry.id !== id) }));
  }

  if (!differences.length && !selected) return null;

  return <>
    {!!differences.length && <section aria-labelledby="safe-difference-title" aria-live="polite" className="w-full max-w-sm rounded-2xl border-2 border-red-400 bg-red-950 p-4 text-white">
      <h2 id="safe-difference-title" className="mb-3 flex items-center gap-2 text-lg font-black"><TriangleAlert size={20} aria-hidden="true"/>Tresordifferenz offen</h2>
      <ul className="grid gap-3">{differences.map((entry) => <li key={entry.id} className="rounded-lg bg-white/10 p-3">
        <strong className="block">{entry.branch} · {entry.businessDate} · {countLabels[entry.countType]}</strong>
        <p className="text-sm">EuroControl-Soll {entry.targetCents == null ? 'fehlt' : formatEuroFromCents(entry.targetCents)} · Ist {formatEuroFromCents(entry.actualCents)}</p>
        {!!entry.differenceCents && <p className="font-bold">Differenz {formatEuroFromCents(entry.differenceCents)}</p>}
        {entry.expectedSafeCents != null && entry.expectedSafeCents !== entry.targetCents && <p className="text-sm">Errechneter Bestand {formatEuroFromCents(entry.expectedSafeCents)}</p>}
        {entry.reason && <p className="mt-1 text-sm">{entry.reason}</p>}
        {status.canResolve && <button type="button" onClick={() => setSelected(entry)} className="mt-2 min-h-11 rounded-lg bg-white px-3 font-bold text-red-950">Differenz klären</button>}
      </li>)}</ul>
    </section>}
    {selected && <ResolutionDialog key={selected.id} entry={selected} onClose={closeResolution}/>}
  </>;
}
