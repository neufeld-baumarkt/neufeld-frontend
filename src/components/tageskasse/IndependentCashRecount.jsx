import { useEffect, useRef, useState } from 'react';
import { kassenabrechnungApi } from '../../lib/kassenabrechnungApi';
import { formatEuroFromCents } from '../../lib/kasseneinzaehlung.mjs';
import { parseMoneyToCents } from '../../lib/tagesabschlussV2.mjs';
import TresorabschlussV2Process from './TresorabschlussV2Process';

export default function IndependentCashRecount({ branch, businessDate }) {
  const [settings, setSettings] = useState(null);
  const [safe, setSafe] = useState(null);
  const [bags, setBags] = useState([]);
  const [reports, setReports] = useState(null);
  const [reportsError, setReportsError] = useState('');
  const [showReports, setShowReports] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(null);
  const nextBag = useRef(1);

  useEffect(() => {
    let active = true;
    kassenabrechnungApi.independentRecountContext(branch).then(({ settings:current }) => { if (active) setSettings(current); })
      .catch((failure) => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [branch, businessDate]);

  const enteredBags = bags.map(({ label, amount }) => ({ label:label.trim(), countedCents:parseMoneyToCents(amount) }));
  const bagTotal = enteredBags.reduce((sum, bag) => sum + (bag.countedCents ?? 0), 0);
  const valid = safe && Number.isSafeInteger(safe.countedTotalCents + bagTotal)
    && enteredBags.every(({ label, countedCents }) => label && countedCents!==null)
    && new Set(enteredBags.map(({label}) => label.toLocaleLowerCase('de-DE'))).size === enteredBags.length;

  async function save() {
    if (!valid || busy) return;
    setBusy(true);
    setError('');
    try {
      const { report } = await kassenabrechnungApi.saveIndependentRecount({ branch, businessDate, safe, bags:enteredBags });
      setSaved(report);
      setReports((current) => current ? [report, ...current] : current);
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  async function openReports() {
    setShowReports(true);
    setReportsError('');
    if (reports) return;
    try {
      const result = await kassenabrechnungApi.independentRecounts(branch);
      setReports(result.reports);
    } catch (failure) { setReportsError(failure.message); }
  }

  return <div className="space-y-4">
    {error&&<p role="alert" className="font-bold text-red-800">{error}</p>}
    {!settings&&!error&&<p role="status">Tresorkontext wird geladen …</p>}
    {settings&&!safe&&<TresorabschlussV2Process
      mode="independent-recount" fixedDrawerCents={settings.fixedDrawerCents}
      littleBerthaCents={settings.littleBerthaCents} onSaveCount={setSafe}
    />}
    {safe&&<>
      <h3 className="text-xl font-black">SafeBags zählen</h3>
      <fieldset disabled={busy||Boolean(saved)} className="space-y-2">
        {bags.map((bag, index) => <div key={bag.id} className="grid gap-2 rounded-xl bg-white p-3 sm:grid-cols-[1fr_1fr_auto]">
          <label>SafeBag<input value={bag.label} maxLength={100} onChange={(e) => setBags((current) => current.map((item) => item.id===bag.id ? { ...item, label:e.target.value } : item))} className="block w-full rounded-lg border px-3 py-2" /></label>
          <label>Gezählt in €<input inputMode="decimal" value={bag.amount} onChange={(e) => setBags((current) => current.map((item) => item.id===bag.id ? { ...item, amount:e.target.value } : item))} className="block w-full rounded-lg border px-3 py-2" /></label>
          <button type="button" className="rounded-xl border px-3 py-2 font-bold" aria-label={`SafeBag ${index+1} entfernen`} onClick={() => setBags((current) => current.filter((item) => item.id!==bag.id))}>Entfernen</button>
        </div>)}
        <button type="button" disabled={bags.length>=50} className="min-h-11 rounded-xl border px-4 font-bold" onClick={() => {
          const id = nextBag.current++;
          setBags((current) => [...current,{ id, label:`SafeBag ${id}`, amount:'' }]);
        }}>SafeBag hinzufügen</button>
      </fieldset>
      <dl className="grid gap-2 rounded-xl bg-white p-4 sm:grid-cols-3">
        <div><dt>Tresor</dt><dd className="font-black">{formatEuroFromCents(safe.countedTotalCents)}</dd></div>
        <div><dt>SafeBags</dt><dd className="font-black">{formatEuroFromCents(bagTotal)}</dd></div>
        <div><dt>Gesamt</dt><dd className="font-black">{formatEuroFromCents(safe.countedTotalCents+bagTotal)}</dd></div>
      </dl>
      {saved ? <p role="status" className="font-bold text-emerald-800">Nachzählung gespeichert.</p> : <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={()=>setSafe(null)} className="min-h-12 rounded-xl border px-4 font-bold">Tresor erneut zählen</button>
        <button type="button" disabled={busy||!valid} onClick={save} className="min-h-12 rounded-xl bg-[#800000] px-4 font-black text-white disabled:opacity-40">Nachzählung speichern</button>
      </div>}
    </>}
    <button type="button" onClick={showReports ? () => setShowReports(false) : openReports} className="min-h-11 rounded-xl border px-4 font-bold">{showReports ? 'Berichte ausblenden' : 'Gespeicherte Nachzählungen anzeigen'}</button>
    {showReports&&<section className="space-y-2">
      {reportsError&&<p role="alert">{reportsError}</p>}
      {!reports&&!reportsError&&<p role="status">Nachzählungen werden geladen …</p>}
      {reports?.length===0&&<p>Es sind keine Nachzählungen gespeichert.</p>}
      {reports?.map((report) => <details key={report.id} className="rounded-xl border bg-white p-3">
        <summary className="cursor-pointer font-bold">{new Date(report.created_at).toLocaleString('de-DE')} · {report.counted_by_name} · {formatEuroFromCents(report.details.totalCents)}</summary>
        <p>Tresor: {formatEuroFromCents(report.details.safe.countedTotalCents)}</p>
        {report.details.bags.map((bag) => <p key={bag.label}>{bag.label}: {formatEuroFromCents(bag.countedCents)}</p>)}
      </details>)}
    </section>}
  </div>;
}
