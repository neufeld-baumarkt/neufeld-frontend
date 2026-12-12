import { useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, ShieldCheck } from 'lucide-react';
import { SAFE_CHECK_LABELS } from '../../lib/tagesabschlussV2.mjs';
import { formatEuroFromCents } from '../../lib/kasseneinzaehlung.mjs';

function Metric({ label, value, money = true }) {
  return <div className="rounded-2xl bg-white p-4"><span className="text-xs font-black uppercase text-black/45">{label}</span><strong className="mt-1 block text-xl sm:text-2xl">{money ? formatEuroFromCents(value) : value}</strong></div>;
}

export default function TagesabschlussV2Finalize({ reportData, calculation, safeCount, closingCount, safeTargetCents, openSafeDifference, missingSafeChecks = [], demoMode = false, guidedClose, safeBagStatus, reason, onReasonChange, onSubmittingChange, onFinalize, onBack }) {
  const [firstPin, setFirstPin] = useState('');
  const [secondPin, setSecondPin] = useState('');
  const projectedDifference = Number.isInteger(safeTargetCents) && Number.isInteger(calculation.expectedSafeAfterSkimCents)
    && safeTargetCents !== calculation.expectedSafeAfterSkimCents;
  const safeDifference = Number.isInteger(safeTargetCents) && safeCount.countedTotalCents !== safeTargetCents;
  const missingTarget = !Number.isInteger(safeTargetCents);
  const missingProjection = !Number.isInteger(calculation.expectedSafeAfterSkimCents);
  const isException = missingSafeChecks.length > 0 || (!demoMode && (safeDifference || projectedDifference || missingProjection || missingTarget || openSafeDifference));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const submittingRef = useRef(false);

  const submit = async () => {
    if (submittingRef.current) return;
    if (!/^\d{4}$/.test(firstPin) || !/^\d{4}$/.test(secondPin)) {
      setError('Bitte beide persönlichen PINs eingeben.');
      return;
    }
    if (firstPin === secondPin) {
      setError('Es müssen zwei unterschiedliche Personen bestätigen.');
      return;
    }
    if (isException && reason.trim().length < 3) {
      setError('Bitte gebt einen Grund für den Ausnahmeabschluss ein.');
      return;
    }
    submittingRef.current = true;
    onSubmittingChange(true);
    setBusy(true);
    setError('');
    try {
      const completed = await onFinalize({
        firstPin,
        secondPin,
        closeException: isException ? { missingChecks: missingSafeChecks, reason: reason.trim() } : null,
      });
      setResult(completed);
      setFirstPin('');
      setSecondPin('');
    } catch (failure) {
      setError(failure.message);
    } finally {
      submittingRef.current = false;
      setBusy(false);
      onSubmittingChange(false);
    }
  };

  if (result) return <div className="mx-auto max-w-3xl text-center">
    <CheckCircle2 className="mx-auto text-emerald-600" size={72}/>
    <h3 className="mt-4 text-3xl font-black">{demoMode?'Demo erfolgreich abgeschlossen':result.report?.closeException?'Abgeschlossen mit Ausnahme':'Tagesabrechnung abgeschlossen'}</h3>
    <p className="mt-2 text-black/60">{demoMode?'Es wurden keine Daten gespeichert.':'Der Geschäftstag ist jetzt Read-only.'}</p>
    <div className="mt-6 grid gap-3 text-left sm:grid-cols-2">
      <Metric label="BaB-SOLL laut EuroControl" value={reportData.eurocontrolBankCents}/>
      <Metric label="BaB nach Abrundung auf volle 5 €" value={calculation.roundedEurocontrolBankCents}/>
      <Metric label="Tresorabschöpfung" value={calculation.skimCents}/>
      <Metric label="BaB gebucht" value={calculation.bookingTotalCents}/>
      <Metric label="Tresor Schlussbestand" value={safeCount.countedTotalCents}/>
      <Metric label="Bestätigt von" value={result.approvals.map((person)=>person.name).join(' · ')} money={false}/>
      <Metric label="Status" value={demoMode?'Demo · nicht gespeichert':'Verbindlich · Read-only'} money={false}/>
    </div>
    {guidedClose&&<section className="mt-6 rounded-2xl bg-white p-5">
      {!demoMode&&safeBagStatus==='pending'&&<p>Die SafeBag-Kontrolle bleibt unter „Fehlende Belege“ offen.</p>}
      <p className="font-black">Schließt die geöffneten Tresore. Schönen Feierabend!</p>
    </section>}
  </div>;

  return <div className="mx-auto max-w-4xl">
    {onBack&&<button type="button" onClick={onBack} className="mb-5 flex min-h-11 items-center gap-2 rounded-xl px-3 font-black text-black/60"><ArrowLeft size={19}/>Zur Übersicht</button>}
    <div className="text-center"><ShieldCheck className="mx-auto text-[#800000]" size={58}/><h3 className="mt-3 text-2xl font-black sm:text-3xl">Tagesabrechnung abschließen</h3></div>
    <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <Metric label="Tagesumsatz" value={reportData.dailyRevenueCents}/>
      <Metric label="Kunden" value={reportData.customerCount} money={false}/>
      <Metric label="Durchschnittsbon" value={reportData.averageReceiptCents}/>
      <Metric label="Einzelabrechnungen" value={closingCount} money={false}/>
      <Metric label="BaB-SOLL laut EuroControl" value={reportData.eurocontrolBankCents}/>
      <Metric label="BaB nach Abrundung auf volle 5 €" value={calculation.roundedEurocontrolBankCents}/>
      <Metric label="Tresorabschöpfung" value={calculation.skimCents}/>
      <Metric label="BaB gebucht" value={calculation.bookingTotalCents}/>
      <Metric label="Tresor Schlussbestand" value={safeCount.countedTotalCents}/>
      <Metric label="Tresordifferenz" value={safeCount.differenceCents}/>
      {guidedClose&&<Metric label="SafeBag-Kontrolle" money={false} value={safeBagStatus==='checked'?'Bestätigt':safeBagStatus==='pending'?'Offen':'Entfällt'}/>}
    </div>
    <div className="mt-5 rounded-2xl border-2 border-amber-300 bg-amber-50 p-4 text-center font-bold text-amber-950">
      {demoMode ? 'Demo: Gebt zwei beliebige unterschiedliche vierstellige Zahlen ein. Sie werden nicht geprüft oder gespeichert.'
        : guidedClose ? 'Mit euren persönlichen App-PINs bestätigt ihr die Tagesabrechnung und die angezeigten Kontrollen.'
          : 'Mit euren PINs bestätigt ihr Tagesabrechnung, SafeBag und Tresorzählung.'}
    </div>
    {isException&&<section className="mt-5 rounded-2xl border-2 border-red-400 bg-red-50 p-4 text-red-950" role="alert">
      <h4 className="font-black">Ausnahmeabschluss</h4>
      {!!missingSafeChecks.length && <p>Fehlende Nachweise: {missingSafeChecks.map((check)=>SAFE_CHECK_LABELS[check]).join(', ')}</p>}
      {missingTarget && <p>Das verbindliche EuroControl-Soll fehlt.</p>}
      {missingProjection && <p>Der rechnerische Vergleichsbestand fehlt.</p>}
      {(safeDifference || projectedDifference || openSafeDifference) && <p>Offene Tresordifferenz. Peter, Alex und Mirko sehen den Fall auf ihrem Dashboard.</p>}
      <label className="mt-3 block font-bold">Begründung für den Ausnahmeabschluss
        <textarea value={reason} onChange={(event)=>onReasonChange(event.target.value)} maxLength={500} className="mt-2 w-full rounded-xl border bg-white p-3"/>
      </label>
    </section>}
    {error&&<div className="mt-4 rounded-xl border-2 border-red-300 bg-red-50 p-4 font-bold text-red-800">{error}</div>}
    <div className="mt-5 grid gap-4 sm:grid-cols-2">
      <label className="text-sm font-black">{demoMode?'Demo-Code 1':'PIN Mitarbeiter 1'}<input type="password" inputMode="numeric" maxLength="4" value={firstPin} onChange={(event)=>setFirstPin(event.target.value.replace(/\D/g,'').slice(0,4))} className="mt-2 min-h-14 w-full rounded-xl border-2 border-black/10 bg-white px-4 text-center text-2xl text-black caret-[#800000] tracking-[.4em] outline-none focus:border-[#800000]"/></label>
      <label className="text-sm font-black">{demoMode?'Demo-Code 2':'PIN Mitarbeiter 2'}<input type="password" inputMode="numeric" maxLength="4" value={secondPin} onChange={(event)=>setSecondPin(event.target.value.replace(/\D/g,'').slice(0,4))} className="mt-2 min-h-14 w-full rounded-xl border-2 border-black/10 bg-white px-4 text-center text-2xl text-black caret-[#800000] tracking-[.4em] outline-none focus:border-[#800000]"/></label>
    </div>
    <button type="button" disabled={busy} onClick={submit} className="mt-6 min-h-14 w-full rounded-xl bg-emerald-700 px-5 text-lg font-black text-white disabled:opacity-50">{busy?'Wird abgeschlossen …':demoMode?'Demo abschließen':isException?'Ausnahmeabschluss bestätigen':'Verbindlich abschließen'}</button>
  </div>;
}
