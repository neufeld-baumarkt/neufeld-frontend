import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Banknote,
  Check,
  CircleAlert,
  KeyRound,
  LockKeyhole,
  RotateCcw,
  ShieldCheck,
  UserRound,
  UsersRound,
  X,
} from 'lucide-react';
import {
  CASH_DENOMINATIONS, countCashCents,
  formatEuroFromCents,
} from '../../lib/kasseneinzaehlung.mjs';
import { needsPersonalPinSetup, personalPinError } from '../../lib/employeePinRules.mjs';
import { activeOpeningForDrawer, replacementOpeningId, replacementStage } from '../../lib/kassenladenAbloesung.mjs';
import { useCashCalculation } from '../../lib/useCashCalculation';
import { useWorkflowDraftAutosave } from '../../lib/useWorkflowDraftAutosave';
import { WorkflowDraftResume, WorkflowDraftStatus } from './WorkflowDraftUi';

const EMPTY_COUNTS = Object.freeze({});
const openingResumeStage = (stage) => ['match', 'second-person-choice', 'adjust'].includes(stage) ? 'difference-choice' : stage;

function PinStep({ title, description, pin, setPin, onSubmit, busy, hint }) {
  return <div className="mx-auto max-w-lg">
    <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#800000] text-white"><LockKeyhole size={32}/></div>
    <h3 className="mt-5 text-center text-2xl font-black">{title}</h3>
    <p className="mt-2 text-center text-black/60">{description}</p>
    <form onSubmit={onSubmit} className="mt-6">
      <label className="block text-sm font-bold" htmlFor="cash-count-pin">Persönlicher Mitarbeiter-PIN</label>
      <input
        id="cash-count-pin"
        type="password"
        inputMode="numeric"
        autoComplete="off"
        maxLength={4}
        value={pin}
        onChange={(event)=>setPin(event.target.value.replace(/\D/g, '').slice(0, 4))}
        className="mt-2 min-h-14 w-full rounded-xl border-2 border-black/15 bg-white px-4 text-center text-3xl font-black text-black caret-[#800000] tracking-[.45em] outline-none focus:border-[#800000] focus:ring-4 focus:ring-[#800000]/10"
        placeholder="••••"
        autoFocus
      />
      {hint&&<p className="mt-2 rounded-lg bg-blue-50 p-3 text-sm text-blue-800">{hint}</p>}
      <button disabled={busy||pin.length!==4} className="mt-5 min-h-12 w-full rounded-xl bg-[#800000] px-5 font-black text-white disabled:cursor-not-allowed disabled:opacity-40">
        {busy?'PIN wird geprüft …':'PIN bestätigen'}
      </button>
    </form>
  </div>;
}

function FirstUsePinStep({ employees, employeeId, setEmployeeId, newPin, setNewPin, confirmPin, setConfirmPin, onSubmit, busy }) {
  return <div className="mx-auto max-w-lg">
    <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-amber-500 text-[#321b00]"><KeyRound size={32}/></div>
    <h3 className="mt-5 text-center text-2xl font-black">Persönlichen PIN festlegen</h3>
    <p className="mt-2 text-center text-black/60">Wähle deinen Namen, wenn du zum ersten Mal einen persönlichen PIN vergibst oder dein PIN zurückgesetzt wurde.</p>
    <form onSubmit={onSubmit} className="mt-6 space-y-4">
      <label className="block text-sm font-bold">Wer bist du?
        <select value={employeeId} onChange={(event)=>setEmployeeId(event.target.value)} className="mt-2 min-h-12 w-full rounded-xl border-2 border-black/15 bg-white px-3 outline-none focus:border-[#800000]">
          <option value="">Namen auswählen</option>
          {employees.map((employee)=><option key={employee.id} value={employee.id}>{employee.display_name}</option>)}
        </select>
      </label>
      <label className="block text-sm font-bold">Neuer persönlicher PIN
        <input type="password" inputMode="numeric" autoComplete="new-password" maxLength={4} value={newPin} onChange={(event)=>setNewPin(event.target.value.replace(/\D/g,'').slice(0,4))} className="mt-2 min-h-14 w-full rounded-xl border-2 border-black/15 bg-white px-4 text-center text-3xl font-black text-black caret-[#800000] tracking-[.45em] outline-none focus:border-[#800000]" placeholder="••••" />
      </label>
      <label className="block text-sm font-bold">Neuen PIN wiederholen
        <input type="password" inputMode="numeric" autoComplete="new-password" maxLength={4} value={confirmPin} onChange={(event)=>setConfirmPin(event.target.value.replace(/\D/g,'').slice(0,4))} className="mt-2 min-h-14 w-full rounded-xl border-2 border-black/15 bg-white px-4 text-center text-3xl font-black text-black caret-[#800000] tracking-[.45em] outline-none focus:border-[#800000]" placeholder="••••" />
      </label>
      <button disabled={busy||!employeeId||newPin.length!==4||confirmPin.length!==4} className="min-h-12 w-full rounded-xl bg-[#800000] px-5 font-black text-white disabled:opacity-40">{busy?'PIN wird gespeichert …':'Persönlichen PIN speichern'}</button>
    </form>
  </div>;
}

function CashGrid({ counts, setCounts, countedCents, targetCents, denominationAmounts, title, instruction }) {
  const inputRefs = useRef([]);

  const moveToNextField = (event, index) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const nextTarget = inputRefs.current[index + 1]
      || event.currentTarget.closest('[role="dialog"]')?.querySelector('[data-cash-count-submit]');
    nextTarget?.focus();
    nextTarget?.select?.();
  };

  return <div>
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h3 className="text-2xl font-black">{title}</h3>
        <p className="mt-1 text-black/60">{instruction}</p>
      </div>
      <div className={`rounded-2xl px-5 py-3 text-right ${countedCents===targetCents?'bg-emerald-100 text-emerald-800':'bg-[#f2ede7] text-[#800000]'}`}>
        <div className="text-xs font-black uppercase tracking-wider">Aktuell gezählt</div>
        <div className="text-3xl font-black">{formatEuroFromCents(countedCents)}</div>
        <div className="text-xs font-bold">Ziel: 250,00 €</div>
      </div>
    </div>
    <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
      {CASH_DENOMINATIONS.map((denomination, index)=><label key={denomination.cents} className="rounded-xl border bg-[#faf9f7] p-3 text-center">
        <span className="text-sm font-black">{denomination.label}</span>
        <input
          inputMode="numeric"
          min="0"
          type="number"
          enterKeyHint={index === CASH_DENOMINATIONS.length - 1 ? 'done' : 'next'}
          ref={(element) => { inputRefs.current[index] = element; }}
          value={counts[denomination.cents]??''}
          onChange={(event)=>setCounts((current)=>({ ...current, [denomination.cents]: event.target.value }))}
          onKeyDown={(event)=>moveToNextField(event, index)}
          onFocus={(event)=>event.currentTarget.select()}
          className="mt-2 min-h-12 w-full rounded-lg border px-2 text-center text-lg font-bold outline-none focus:border-[#800000] focus:ring-2 focus:ring-[#800000]/15"
        />
        <span className="mt-1 block text-xs text-black/45">= {formatEuroFromCents(denominationAmounts?.[denomination.cents]||0)}</span>
      </label>)}
    </div>
  </div>;
}

export default function KasseneinzaehlModal({ branch, businessDate, initialDraft, saveDraft, closeDraft, onClose, verifyPin, previousClosingFor, activeOpenings = [], loadFirstUseCandidates, activatePin, onComplete, calculateCash }) {
  const restored = initialDraft?.state || {};
  const [stage, setStage] = useState(initialDraft ? 'resume' : 'pin');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [employee, setEmployee] = useState(restored.employee || null);
  const [drawerNumber, setDrawerNumber] = useState(restored.drawerNumber || null);
  const [counts, setCounts] = useState(restored.counts || EMPTY_COUNTS);
  const [attempts, setAttempts] = useState(restored.attempts || []);
  const [counter, setCounter] = useState(restored.counter || null);
  const [previousClosing, setPreviousClosing] = useState(restored.previousClosing || null);
  const [activeOpening, setActiveOpening] = useState(restored.activeOpening || null);
  const [replacementConfirmed, setReplacementConfirmed] = useState(restored.replacementConfirmed === true);
  const [result, setResult] = useState(null);
  const [firstUseEmployees, setFirstUseEmployees] = useState([]);
  const [firstUseEmployeeId, setFirstUseEmployeeId] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [firstUseSecondPerson, setFirstUseSecondPerson] = useState(false);
  const [resumeTargetStage, setResumeTargetStage] = useState('');
  const [resumeNeedsCounter, setResumeNeedsCounter] = useState(false);
  const [coinReview, setCoinReview] = useState(null);
  const [acknowledgedCoinWarning, setAcknowledgedCoinWarning] = useState(restored.acknowledgedCoinWarning ?? null);
  const calculationPayload=useMemo(()=>({counts,attemptsCount:attempts.length,drawerNumber}),[attempts.length,counts,drawerNumber]);
  const {calculation}=useCashCalculation({calculate:calculateCash,workflow:'opening',payload:calculationPayload,enabled:Boolean(drawerNumber),initialValue:{targetCents:25000,countedCents:0,differenceCents:-25000,previousDifferenceAvailable:false,recountRecommended:false}});
  const countedCents=calculation?.countedCents||0;
  const differenceCents=calculation?.differenceCents??-25000;
  const targetCents=calculation?.targetCents||25000;
  const draftState = useMemo(()=>({
    employee: employee ? { id: employee.id, name: employee.name } : null,
    counter: counter ? { id: counter.id, name: counter.name } : null,
    drawerNumber, counts, acknowledgedCoinWarning, attempts: attempts.map((attempt)=>({ ...attempt, countedBy: attempt.countedBy ? { id: attempt.countedBy.id, name: attempt.countedBy.name } : null })), previousClosing, activeOpening, replacementConfirmed,
  }), [acknowledgedCoinWarning, activeOpening, attempts, counter, counts, drawerNumber, employee, previousClosing, replacementConfirmed]);
  const autosaveEnabled = Boolean(employee && !['resume','pin','first-use-pin','second-pin','complete'].includes(stage));
  const draftSave = useWorkflowDraftAutosave({ enabled: autosaveEnabled, initialDraft, stage, state: draftState, saveDraft });
  const closeSafely = useCallback(async () => {
    if (busy) return;
    if (stage === 'complete') return onClose();
    setError('');
    try { await draftSave.flush(); onClose(); }
    catch (failure) { setError(`Der Zwischenstand konnte nicht gespeichert werden: ${failure.message}`); }
  }, [busy, draftSave.flush, onClose, stage]);

  useEffect(()=>{
    const closeOnEscape = (event) => { if (event.key === 'Escape') void closeSafely(); };
    window.addEventListener('keydown', closeOnEscape);
    return ()=>window.removeEventListener('keydown', closeOnEscape);
  }, [closeSafely]);

  const authenticate = async (event, secondPerson = false) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (needsPersonalPinSetup(pin)) {
        if (!loadFirstUseCandidates || !activatePin) throw new Error('Die Erst-PIN-Einrichtung ist noch nicht verfügbar.');
        const candidates = await loadFirstUseCandidates({ branch });
        if (!candidates.length) throw new Error('Aktuell wartet kein aktiver Mitarbeiter auf die PIN-Vergabe.');
        setFirstUseEmployees(candidates);
        setFirstUseEmployeeId('');
        setNewPin('');
        setConfirmPin('');
        setFirstUseSecondPerson(secondPerson);
        setStage('first-use-pin');
        return;
      }
      const identified = await verifyPin(pin, { branch, excludeEmployeeId: secondPerson ? employee?.id : null });
      if (secondPerson) {
        if (resumeNeedsCounter && String(identified.id)!==String(restored.counter?.id)) throw new Error('Diese Einzählung kann nur von der zuvor beteiligten zweiten Person fortgesetzt werden.');
        setCounter(identified);
        setAttempts((current)=>current.map((attempt)=>String(attempt.countedBy?.id)===String(identified.id)?{...attempt,countedBy:identified}:attempt));
        setPin('');
        if (resumeNeedsCounter) {
          setResumeNeedsCounter(false);
          setStage(resumeTargetStage || 'count');
          setResumeTargetStage('');
        } else {
          setCounts({});
          setStage('count');
        }
      } else {
        if (resumeTargetStage) {
          if (String(identified.id)!==String(restored.employee?.id)) throw new Error('Diese Einzählung kann nur von der Person fortgesetzt werden, die sie begonnen hat.');
          setEmployee(identified);
          setAttempts((current)=>current.map((attempt)=>String(attempt.countedBy?.id)===String(identified.id)?{...attempt,countedBy:identified}:attempt));
          setPin('');
          if (restored.counter?.id) { setResumeNeedsCounter(true); setStage('second-pin'); }
          else { setStage(resumeTargetStage); setResumeTargetStage(''); }
          return;
        }
        setEmployee(identified);
        setPin('');
        setStage('drawer');
      }
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  const completeFirstUse = async (event) => {
    event.preventDefault();
    setError('');
    const pinError = personalPinError(newPin, confirmPin);
    if (pinError) return setError(pinError);
    setBusy(true);
    try {
      await activatePin({ employeeId: Number(firstUseEmployeeId), currentPin: '0000', newPin, confirmPin });
      const identified = await verifyPin(newPin, { branch, excludeEmployeeId: firstUseSecondPerson ? employee?.id : null });
      setPin('');
      setNewPin('');
      setConfirmPin('');
      if (firstUseSecondPerson) {
        setCounter(identified);
        setCounts({});
        setStage('count');
      } else {
        setEmployee(identified);
        setStage('drawer');
      }
    } catch (failure) {
      setError(failure.message);
      if (failure.code === 'PIN_SETUP_UNAVAILABLE') {
        setFirstUseEmployeeId('');
        setNewPin('');
        setConfirmPin('');
        const candidates = await loadFirstUseCandidates({ branch }).catch(() => []);
        setFirstUseEmployees(candidates);
        if (!candidates.length) {
          setPin('');
          setStage(firstUseSecondPerson ? 'second-pin' : 'pin');
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const chooseDrawer = async (number) => {
    setError('');
    setBusy(true);
    try {
      const [previous, occupied] = await Promise.all([
        previousClosingFor({ branch, businessDate, drawerNumber: number }),
        Promise.resolve(activeOpeningForDrawer(activeOpenings, number)),
      ]);
      setDrawerNumber(number);
      setPreviousClosing(previous);
      setActiveOpening(occupied);
      setReplacementConfirmed(false);
      setStage(replacementStage(occupied));
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  const finish = async (openingCents, carryoverDecision = 'none', { includeCurrent = true, finalCountedCents = countedCents, coinAcknowledgement = acknowledgedCoinWarning } = {}) => {
    setBusy(true); setError('');
    const completedAttempts = includeCurrent
      ? [...attempts, { countedCents:finalCountedCents, countedBy: counter||employee, denominationCounts: { ...counts } }]
      : attempts;
    try {
      const verifiedPeople = [employee, counter].filter(Boolean);
      const requestAttempts = completedAttempts.map((attempt) => {
        const verifiedCounter = verifiedPeople.find((person) => String(person.id) === String(attempt.countedBy?.id));
        const proofToken = attempt.countedBy?.proofToken || verifiedCounter?.proofToken;
        if (!proofToken) throw new Error('Die persönliche Bestätigung der zählenden Person ist abgelaufen. Bitte öffne die Einzählung erneut und bestätige den PIN.');
        return { counts: attempt.denominationCounts, proofToken };
      });
      await draftSave.flush();
      const saved = await onComplete({
        branch, businessDate, drawerNumber, carryoverDecision,
        previousClosingId: previousClosing?.id || null,
        acknowledgedCoinWarning: coinAcknowledgement,
        replaceActiveOpeningId: replacementOpeningId(activeOpening, replacementConfirmed),
        attempts: requestAttempts,
      });
      await closeDraft?.('completed', draftSave.revisionRef.current);
      setResult({
      employee,
      counter,
      drawerNumber,
      openingCents,
      openingDifferenceCents: saved?.opening?.openingDifferenceCents ?? saved?.openingDifferenceCents ?? differenceCents,
      carryoverDecision,
        attempts: completedAttempts,
        opening: saved?.opening,
        coinWarning: saved?.coinWarning ?? coinAcknowledgement,
      });
      setStage('complete');
    } catch (failure) {
      if (failure.code === 'DRAWER_OCCUPIED' && failure.activeOpening?.id) {
        setActiveOpening(failure.activeOpening);
        setReplacementConfirmed(false);
        setStage('occupied-drawer');
        setError('');
      } else {
        setError(failure.message);
      }
    }
    finally { setBusy(false); }
  };

  const continueCount = (checked) => {
    const reason = checked.coinWarning?.reason ?? null;
    setCoinReview(null);
    setAcknowledgedCoinWarning(reason);
    if (checked.countedCents === checked.targetCents) {
      return finish(checked.countedCents, 'none', { finalCountedCents:checked.countedCents, coinAcknowledgement:reason });
    }
    const updated = [...attempts, { countedCents:checked.countedCents, countedBy:counter||employee, denominationCounts:{ ...counts } }];
    setAttempts(updated);
    setStage('difference-choice');
  };

  const checkCount = async () => {
    setError('');
    setBusy(true);
    let checked;
    try {
      checked = await calculateCash('opening', {
        ...calculationPayload, checkCoinBalance:true, proofToken:(counter||employee).proofToken,
      }, AbortSignal.timeout(1000));
    } catch (failure) {
      if (failure.name !== 'TimeoutError') return setError(failure.message);
      const hasCoins = CASH_DENOMINATIONS.some(({ cents }) => cents <= 200 && Number(counts[cents]) > 0);
      checked = { countedCents:countCashCents(counts), targetCents, coinWarning:hasCoins ? null : { reason:'no_coins' } };
    } finally {
      setBusy(false);
    }
    if (checked.countedCents <= 0) return setError('Bitte zuerst die Stückelungen der Lade eintragen.');
    if (checked.coinWarning) setCoinReview(checked);
    else await continueCount(checked);
  };

  const startAnotherCount = () => {
    setCounts({});
    setStage('count');
  };

  const discardDraft = async () => {
    setBusy(true); setError('');
    try {
      await closeDraft?.('discarded', Number(initialDraft.revision));
      setEmployee(null); setCounter(null); setDrawerNumber(null); setCounts({}); setAttempts([]); setPreviousClosing(null); setActiveOpening(null); setReplacementConfirmed(false); setStage('pin');
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  };

  const progress = ['resume','pin','first-use-pin','drawer','occupied-drawer','count','difference-choice','second-pin','complete'];
  const progressIndex = Math.max(0, progress.indexOf(stage));

  return <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/65 p-0 backdrop-blur-sm sm:items-center sm:p-5" role="dialog" aria-modal="true" aria-labelledby="cash-count-title">
    <div className="flex max-h-[100dvh] w-full max-w-5xl flex-col overflow-hidden rounded-t-3xl bg-[#f7f4ef] text-black shadow-2xl sm:max-h-[94dvh] sm:rounded-3xl">
      <header className="flex items-center justify-between gap-3 bg-[#800000] px-4 py-4 text-white sm:px-6">
        <div>
          <div className="text-xs font-bold uppercase tracking-[.2em] text-white/65">Tageskassenabrechnung</div>
          <h2 id="cash-count-title" className="text-xl font-black sm:text-2xl">Kasse einzählen</h2>
        </div>
        <button type="button" onClick={closeSafely} aria-label="Modal schließen" className="flex min-h-11 min-w-11 items-center justify-center rounded-full hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"><X/></button>
      </header>
      <div className="h-1 bg-black/10"><div className="h-full bg-amber-400 transition-all" style={{ width: `${Math.min(100, ((progressIndex+1)/progress.length)*100)}%` }}/></div>

      <div className="overflow-y-auto p-4 sm:p-7">
        {stage!=='resume'&&stage!=='complete'&&<WorkflowDraftStatus status={draftSave.status} lastSavedAt={draftSave.lastSavedAt}/>}
        <div className="mb-5 flex flex-wrap gap-2 text-xs font-bold">
          <span className="rounded-full bg-white px-3 py-1.5 shadow-sm">Filiale: {branch||'nicht zugeordnet'}</span>
          <span className="rounded-full bg-white px-3 py-1.5 shadow-sm">Geschäftstag: {businessDate}</span>
          {employee&&<span className="rounded-full bg-white px-3 py-1.5 shadow-sm">Mitarbeiter: {employee.name}</span>}
          {drawerNumber&&<span className="rounded-full bg-white px-3 py-1.5 shadow-sm">Lade {drawerNumber}</span>}
        </div>
        {error&&<div role="alert" className="mb-5 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-4 font-bold text-red-800"><CircleAlert className="mt-0.5 shrink-0" size={20}/>{error}</div>}

        {stage==='resume'&&<WorkflowDraftResume title="Kasse einzählen" description={restored.drawerNumber?`Lade ${restored.drawerNumber}`:''} savedAt={initialDraft.savedAt} busy={busy} onDiscard={discardDraft} onContinue={()=>{setResumeTargetStage(openingResumeStage(initialDraft.stage));setEmployee(restored.employee);setCounter(restored.counter);setPin('');setStage('pin');}}/>}

        {stage==='pin'&&<PinStep title={resumeTargetStage?'Einzählung erneut bestätigen':'Wer beginnt diese Kassenschicht?'} description={resumeTargetStage?'Bitte bestätige deine Identität, bevor der gespeicherte Stand geöffnet wird.':'Mit deinem persönlichen PIN beginnt die Einzählung und wird dir eindeutig zugeordnet.'} pin={pin} setPin={setPin} onSubmit={authenticate} busy={busy}/>}

        {stage==='first-use-pin'&&<FirstUsePinStep employees={firstUseEmployees} employeeId={firstUseEmployeeId} setEmployeeId={setFirstUseEmployeeId} newPin={newPin} setNewPin={setNewPin} confirmPin={confirmPin} setConfirmPin={setConfirmPin} onSubmit={completeFirstUse} busy={busy}/>}

        {stage==='drawer'&&<div>
          <div className="text-center"><Banknote className="mx-auto text-[#800000]" size={48}/><h3 className="mt-3 text-2xl font-black">Welche Lade zählst du ein?</h3><p className="mt-2 text-black/60">Die Zuordnung bleibt für die gesamte Kassenschicht bestehen.</p></div>
          <div className="mx-auto mt-7 grid max-w-xl grid-cols-2 gap-4">{[1,2].map((number)=><button key={number} onClick={()=>chooseDrawer(number)} className="aspect-square rounded-full border-4 border-[#800000]/20 bg-white text-2xl font-black text-[#800000] shadow-lg transition hover:-translate-y-1 hover:border-[#800000] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#800000]/20">Lade<br/><span className="text-6xl">{number}</span></button>)}</div>
        </div>}

        {stage==='occupied-drawer'&&<div className="mx-auto max-w-2xl text-center">
          <CircleAlert className="mx-auto text-amber-600" size={60}/>
          <h3 className="mt-4 text-2xl font-black">Lade {drawerNumber} ist noch besetzt</h3>
          <p className="mt-3 text-black/65">Diese Lade wurde heute von <strong>{activeOpening?.employee?.name || activeOpening?.employeeName || 'einer anderen Person'}</strong> eingezählt und noch nicht abgerechnet.</p>
          <div className="mt-5 rounded-2xl border-2 border-amber-300 bg-amber-50 p-4 text-left text-amber-950">
            <strong>Wenn du die Lade jetzt übernimmst:</strong>
            <p className="mt-1">Die bisherige Kassenschicht wird als „Abgelöst · nicht abgerechnet“ beendet. Danach zählst du die Lade vollständig neu ein.</p>
          </div>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
            <button type="button" disabled={busy} onClick={()=>{setDrawerNumber(null);setPreviousClosing(null);setActiveOpening(null);setReplacementConfirmed(false);setStage('drawer');}} className="min-h-12 rounded-xl border-2 border-black/15 bg-white px-6 font-black">Andere Lade wählen</button>
            <button type="button" disabled={busy} onClick={()=>{setReplacementConfirmed(true);setStage('count');}} className="min-h-12 rounded-xl bg-[#800000] px-6 font-black text-white">Lade verbindlich ablösen</button>
          </div>
        </div>}

        {stage==='count'&&<fieldset disabled={busy}><CashGrid counts={counts} setCounts={(next)=>{setCoinReview(null);setCounts(next);}} countedCents={countedCents} targetCents={targetCents} denominationAmounts={calculation?.denominationAmounts} title={attempts.length===0?'Lade vollständig zählen':counter?`${counter.name} zählt jetzt nach`:'Bitte vollständig nachzählen'} instruction={attempts.length===0?'Trage nur die Anzahl jeder Münze und jedes Scheins ein. Das Backend rechnet automatisch.':'Beginne die Zählung erneut bei null. Die vorherige Zählung bleibt im Protokoll erhalten.'}/></fieldset>}

        {stage==='difference-choice'&&<div className="mx-auto max-w-3xl text-center">
          <CircleAlert className={`mx-auto ${calculation?.recountRecommended?'text-amber-700':'text-[#800000]'}`} size={56}/>
          <h3 className="mt-4 text-2xl font-black">Abweichung festgestellt</h3>
          <p className="mt-3 text-black/65">Gezählt wurden <strong>{formatEuroFromCents(countedCents)}</strong>. Das sind <strong>{formatEuroFromCents(differenceCents,{signed:true})}</strong> gegenüber dem vorgesehenen Anfangsbestand.</p>
          {calculation?.previousDifferenceAvailable&&<div className="mt-5 rounded-2xl border-2 border-blue-300 bg-blue-50 p-4 text-left text-blue-950"><strong>Letzter gespeicherter Stand dieser Lade: {formatEuroFromCents(previousClosing.differenceCents,{signed:true})} Differenz.</strong><p className="mt-1 text-sm">Du darfst die jetzt gezählte Abweichung unabhängig von diesem Betrag als neuen Anfangsbestand übernehmen oder die Lade auf 250,00 € ausgleichen.</p></div>}
          {calculation?.recountRecommended&&<div className="mt-5 rounded-2xl border-2 border-amber-400 bg-amber-50 p-4 text-left text-amber-950"><strong>Eine freiwillige Kontrollzählung wird empfohlen.</strong><p className="mt-1 text-sm">Die Abweichung ist größer als 2,00 € und für diese Lade ist keine Vorgängerdifferenz gespeichert. Du entscheidest trotzdem selbst, wie du fortfährst.</p></div>}
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <button disabled={busy} onClick={()=>finish(countedCents,'keep-in-drawer',{includeCurrent:attempts.length===0})} className="min-h-28 rounded-2xl bg-emerald-700 p-4 text-left font-black text-white disabled:opacity-50"><Check className="mb-2"/>Mit {formatEuroFromCents(countedCents)} übernehmen<span className="mt-1 block text-sm font-normal text-white/75">Die Kassenschicht startet mit der tatsächlich gezählten Differenz.</span></button>
            <button disabled={busy} onClick={()=>finish(targetCents,'normalize-to-target',{includeCurrent:attempts.length===0})} className="min-h-28 rounded-2xl bg-[#800000] p-4 text-left font-black text-white disabled:opacity-50"><Banknote className="mb-2"/>{differenceCents>0?`${formatEuroFromCents(differenceCents)} entnommen`:`${formatEuroFromCents(Math.abs(differenceCents))} aufgefüllt`} – mit 250,00 € speichern<span className="mt-1 block text-sm font-normal text-white/75">Keine weitere Kontrollzählung erforderlich.</span></button>
            <button disabled={busy} onClick={()=>finish(targetCents,'normalize-to-target',{includeCurrent:attempts.length===0})} className="min-h-24 rounded-2xl border-2 border-[#800000] bg-white p-4 text-left font-black text-[#800000] disabled:opacity-50"><ShieldCheck className="mb-2"/>Es waren 250,00 €<span className="mt-1 block text-sm font-normal text-black/55">Die Eingabe wird auf den verbindlichen Anfangsbestand korrigiert.</span></button>
            <button disabled={busy} onClick={startAnotherCount} className="min-h-24 rounded-2xl border-2 border-black/15 bg-white p-4 text-left font-black disabled:opacity-50"><RotateCcw className="mb-2"/>Freiwillig noch einmal zählen<span className="mt-1 block text-sm font-normal text-black/55">Die bisherige Zählung bleibt im Protokoll erhalten.</span></button>
          </div>
        </div>}

        {stage==='second-person-choice'&&<div className="mx-auto max-w-2xl text-center">
          <UsersRound className="mx-auto text-amber-700" size={56}/><h3 className="mt-4 text-2xl font-black">Bitte nach Möglichkeit eine zweite Person zählen lassen</h3><p className="mt-3 text-black/65">Auch die Korrekturzählung weicht ab. Eine andere Person senkt jetzt das Risiko eines wiederholten Zählfehlers.</p>
          <div className="mt-6 grid gap-3 sm:grid-cols-2"><button onClick={()=>{setPin('');setStage('second-pin');}} className="min-h-24 rounded-2xl bg-[#800000] p-4 font-black text-white"><UsersRound className="mx-auto mb-2"/>Zweite Person übernimmt</button><button onClick={startAnotherCount} className="min-h-24 rounded-2xl border-2 border-black/15 bg-white p-4 font-black"><UserRound className="mx-auto mb-2"/>Ich zähle selbst erneut</button></div>
        </div>}

        {stage==='second-pin'&&<PinStep title="Zweite Person bestätigen" description="Die nachzählende Person bestätigt sich mit ihrem eigenen PIN." pin={pin} setPin={setPin} onSubmit={(event)=>authenticate(event,true)} busy={busy}/>}

        {stage==='adjust'&&<div className="mx-auto max-w-2xl text-center">
          <RotateCcw className="mx-auto text-[#800000]" size={56}/><h3 className="mt-4 text-2xl font-black">Lade auf 250,00 € ausgleichen</h3><p className="mt-3 text-black/65">{calculation?.adjustmentAction==='skim'?`Bitte ${formatEuroFromCents(calculation?.adjustmentAmountCents)} abschöpfen.`:`Bitte ${formatEuroFromCents(calculation?.adjustmentAmountCents)} auffüllen.`} Danach muss eine abschließende Kontrollzählung exakt 250,00 € ergeben.</p>
          <button onClick={startAnotherCount} className="mt-6 min-h-12 rounded-xl bg-[#800000] px-6 font-black text-white">Ausgleich durchgeführt – Kontrollzählung starten</button>
        </div>}

        {stage==='complete'&&<div className="mx-auto max-w-2xl text-center">
          <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-emerald-600 text-white"><Check size={46}/></div>
          <h3 className="mt-5 text-3xl font-black">Kasse ist eingezählt</h3><p className="mt-2 text-black/60">Die Kassenschicht von {result.employee.name} mit Lade {result.drawerNumber} kann beginnen.</p>
          <div className="mt-6 grid gap-3 rounded-2xl bg-white p-5 text-left shadow-sm sm:grid-cols-2"><div><span className="text-xs font-bold uppercase text-black/45">Verbindlicher Anfangsbestand</span><strong className="mt-1 block text-2xl">{formatEuroFromCents(result.openingCents)}</strong></div><div><span className="text-xs font-bold uppercase text-black/45">Status</span><strong className="mt-1 block text-lg text-emerald-700">{result.carryoverDecision==='keep-in-drawer'?'Vorgängerdifferenz übernommen':result.coinWarning?'Eingezählt mit Münzgeldhinweis':'Ordnungsgemäß eingezählt'}</strong></div></div>
          <button onClick={onClose} className="mt-6 min-h-12 rounded-xl bg-emerald-700 px-7 font-black text-white">Fertig</button>
        </div>}
      </div>

      {stage==='count'&&coinReview&&<div role="alert" className="mx-4 mt-2 shrink-0 rounded-2xl border-2 border-amber-400 bg-amber-50 p-4 text-amber-950 sm:mx-7">
        <strong>{coinReview.coinWarning.reason==='no_coins' ? 'Keine Münzen erfasst' : 'Deutlich weniger Münzgeld in der Lade'}</strong>
        {coinReview.coinWarning.referenceCoinCents!=null&&<p>Letzte Abrechnung der Lade: {formatEuroFromCents(coinReview.coinWarning.referenceCoinCents)} Münzgeld. Jetzt gezählt: {formatEuroFromCents(coinReview.coinWarning.countedCoinCents)}.</p>}
        <p>Bitte prüfe die Stückelung. Falls sie stimmt, kannst du mit der Einzählung fortfahren.</p>
      </div>}
      {stage==='count'&&<footer className="flex flex-col-reverse gap-3 border-t bg-white px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-7"><button type="button" disabled={busy} onClick={()=>{setCoinReview(null);setStage(drawerNumber?'drawer':'pin');}} className="min-h-12 rounded-xl border px-5 font-bold"><ArrowLeft className="mr-2 inline" size={18}/>Zurück</button><button type="button" disabled={busy} data-cash-count-submit onClick={()=>coinReview ? continueCount(coinReview) : checkCount()} className="min-h-12 rounded-xl bg-[#800000] px-6 font-black text-white">{coinReview ? 'Trotzdem weiter' : 'Zählung prüfen'}</button></footer>}
    </div>
  </div>;
}
