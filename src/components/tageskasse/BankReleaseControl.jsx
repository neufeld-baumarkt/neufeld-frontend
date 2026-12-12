import { useEffect, useState } from 'react';
import { kassenabrechnungApi } from '../../lib/kassenabrechnungApi';
import { CASH_DENOMINATIONS, countCashCents, formatEuroFromCents } from '../../lib/kasseneinzaehlung.mjs';
import QuantityGrid from './QuantityGrid';

const notes = CASH_DENOMINATIONS.filter(({ cents }) => cents >= 500);
const button = 'min-h-12 rounded-xl bg-[#800000] px-5 font-black text-white disabled:opacity-40';
const field = 'mt-1 w-full rounded-xl border bg-white px-3 py-2';

export default function BankReleaseControl({ branch, initialDayId, afterDayClose, onDocumentWithoutCount, onReleased }) {
  const [days, setDays] = useState([]);
  const [dayId, setDayId] = useState(initialDayId || '');
  const [day, setDay] = useState(null);
  const [canOverride, setCanOverride] = useState(false);
  const [banknoteCounts, setBanknoteCounts] = useState({});
  const [override, setOverride] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(!initialDayId);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (initialDayId) return;
    let active = true;
    kassenabrechnungApi.bankReleaseDays(branch).then((result) => {
      if (!active) return;
      setDays(result.days);
      setCanOverride(result.canOverride);
      setDayId((result.days.find((item) => !item.release) ?? result.days[0])?.id ?? '');
    }).catch((failure) => { if (active) setError(failure.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [branch, initialDayId]);

  useEffect(() => {
    if (!dayId) return;
    let active = true;
    kassenabrechnungApi.bankReleaseDay(branch, dayId)
      .then((result) => { if (active) { setDay(result); setCanOverride(Boolean(result.canOverride)); } })
      .catch((failure) => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [branch, dayId]);

  function selectDay(event) {
    setDay(null);
    setError('');
    setBanknoteCounts({});
    setOverride(false);
    setReason('');
    setDayId(event.target.value);
  }

  const expectedCents = day?.remainingCents ?? day?.bookedCents;
  const countMatches = expectedCents != null
    && Object.values(banknoteCounts).some((value) => value !== '')
    && Object.values(banknoteCounts).every((value) => Number.isSafeInteger(Number(value)) && Number(value) >= 0)
    && countCashCents(banknoteCounts) === expectedCents;
  const ready = override ? reason.trim().length >= 5 : day?.access === true && day.bookedCents != null || countMatches;

  async function release(event) {
    event.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError('');
    try {
      const payload = override ? { override:true, reason } : {
        banknoteCounts:Object.fromEntries(Object.entries(banknoteCounts).map(([unit, value]) => [unit, Number(value)])),
      };
      const { release:confirmed } = await kassenabrechnungApi.releaseToBank(branch, day.id, payload);
      setDay({ ...day, release:confirmed });
      onReleased?.(day.id);
      setDays((current) => current.map((item) => item.id === day.id ? { ...item, release:confirmed } : item));
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <div>
    {error&&<p role="alert" className="mb-4 font-bold text-red-800">{error}</p>}
    {loading&&<p role="status">Abgeschlossene Geschäftstage werden geladen …</p>}
    {!initialDayId&&!loading&&!days.length&&!error&&<p>Es gibt keine abgeschlossenen Geschäftstage.</p>}
    {!!days.length&&<label className="block font-bold">Geschäftstag
      <select value={dayId} onChange={selectDay} disabled={busy} className={field}>
        {days.map((item) => <option key={item.id} value={item.id}>{item.businessDate} · {item.release ? 'Freigegeben' : 'Freigabe offen'}</option>)}
      </select>
    </label>}
    {dayId&&!day&&!error&&<p role="status" className="mt-3">Einzelabrechnungen werden geladen …</p>}
    {day?.release&&<section className="mt-4 rounded-xl bg-emerald-100 p-4">
      <strong>Zur Bank freigegeben</strong>
      <p>{day.release.releasedBy} · {new Date(day.release.createdAt).toLocaleString('de-DE')}</p>
      {day.release.method==='override'&&<p>Ausnahme: {day.release.reason}</p>}
      {afterDayClose&&<p className="mt-3 font-black">Schließt die geöffneten Tresore. Schönen Feierabend!</p>}
    </section>}
    {day?.depositCompleted&&!day.release&&<p className="mt-4 font-bold">Einzahlungsbeleg liegt bereits vor.</p>}
    {day&&!day.release&&!day.depositCompleted&&<form onSubmit={release} className="mt-4 space-y-4">
      {day.bookedCents!=null&&<p className="font-bold">Gebuchtes Bar an Bank: {formatEuroFromCents(day.bookedCents)}</p>}
      {!!day.depositedCents&&<p>Bereits belegt: {formatEuroFromCents(day.depositedCents)} · Noch zu zählen: {formatEuroFromCents(expectedCents)}</p>}
      {day.bookedCents==null&&<p role="status">Für diesen Abschluss fehlt der verbindliche BaB-Betrag.</p>}
      {day.access===true&&<p>Die Bankstückelung wurde bei der Endabrechnung physisch gezählt.</p>}
      {day.access!==true&&!override&&<>
        <p className="font-bold">Zählt die Scheine im SafeBag. Die App vergleicht die Summe mit dem gebuchten Bar-an-Bank-Betrag des Geschäftstags.</p>
        <fieldset disabled={busy}>
          <legend className="mb-2 font-black">Stückelung im SafeBag</legend>
          <QuantityGrid denominations={notes} counts={banknoteCounts} setCounts={setBanknoteCounts} amounts={Object.fromEntries(notes.map(({ cents }) => [cents, cents * Number(banknoteCounts[cents] || 0)]))} submitSelector="[data-bank-release]" />
        </fieldset>
        <p>Gezählt: <strong>{formatEuroFromCents(countCashCents(banknoteCounts))}</strong></p>
      </>}
      {!afterDayClose&&canOverride&&(day.access!==true||day.bookedCents===null)&&<label className="block">
        <input type="checkbox" checked={override} onChange={(event) => setOverride(event.target.checked)} disabled={busy} /> Kontrolle mit Begründung aufheben
      </label>}
      {override&&<label className="block font-bold">Begründung
        <textarea className={field} value={reason} onChange={(event) => setReason(event.target.value)} maxLength={1000} disabled={busy} />
      </label>}
      <div className="flex flex-wrap gap-3">
        <button type="submit" data-bank-release disabled={!ready||busy} className={button}>Zur Bank freigeben</button>
        {!afterDayClose&&day.access!==true&&onDocumentWithoutCount&&<button type="button" disabled={busy} onClick={() => onDocumentWithoutCount(day.id)} className="min-h-12 rounded-xl border border-amber-700 bg-amber-50 px-5 font-bold text-amber-950">Einzahlung ohne Zählung dokumentieren</button>}
      </div>
    </form>}
  </div>;
}
