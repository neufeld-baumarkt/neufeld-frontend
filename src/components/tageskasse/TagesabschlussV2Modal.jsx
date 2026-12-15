import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleHelp,
  Clock3,
  Landmark,
  LockKeyhole,
  Monitor,
  RefreshCw,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { formatEuroFromCents } from '../../lib/kasseneinzaehlung.mjs';
import { BANK_BOOKING_INFO_TEXT, SAFE_CHECK_LABELS, buildDayCloseV2ViewModel, safeBagCountMatches, usesDeferredSafeAccess } from '../../lib/tagesabschlussV2.mjs';
import { finalizeDayCloseDemo } from '../../lib/tagesabschlussDemo.mjs';
import { useCashCalculation } from '../../lib/useCashCalculation';
import { useWorkflowDraftAutosave } from '../../lib/useWorkflowDraftAutosave';
import TagesabschlussSafeBag from './TagesabschlussSafeBag';
import BarAnBankV2Process from './BarAnBankV2Process';
import TagesabschlussV2Finalize from './TagesabschlussV2Finalize';
import TresorabschlussV2Process from './TresorabschlussV2Process';
import { WorkflowDraftResume, WorkflowDraftStatus } from './WorkflowDraftUi';

const dateTime = (value) => value
  ? new Intl.DateTimeFormat('de-DE', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value))
  : 'Noch nicht gezählt';

const typeLabel = (value) => ({ morning: 'Morgenzählung', handover: 'Schichtübergabe', closing: 'Abendzählung' }[value] || 'Tresorzählung');

const groupIcons = {
  Vorbereitung: Banknote,
  'Am PC': Monitor,
  'Am Tresor': Landmark,
  Abschluss: ShieldCheck,
};

function MoneyValue({ cents, empty = 'Noch nicht erfasst' }) {
  return <strong className="mt-1 block text-2xl sm:text-3xl">{Number.isInteger(cents) ? formatEuroFromCents(cents) : empty}</strong>;
}

function SummaryCard({ label, children, tone = 'neutral' }) {
  const tones = {
    neutral: 'border-black/10 bg-white',
    amber: 'border-amber-300 bg-amber-50 text-amber-950',
    green: 'border-emerald-300 bg-emerald-50 text-emerald-950',
  };
  return <div className={`rounded-2xl border-2 p-4 ${tones[tone]}`}>
    <span className="text-xs font-black uppercase tracking-wide opacity-50">{label}</span>
    {children}
  </div>;
}

const emptyReport = { dailyRevenue: '', customerCount: '', averageReceipt: '', eurocontrolBank: '' };

function Field({ label, name, value, error, onChange, integer = false }) {
  return <label className="block text-sm font-black">{label}
    <input name={name} value={value} onChange={onChange} inputMode={integer ? 'numeric' : 'decimal'} autoComplete="off" className={`mt-2 min-h-14 w-full rounded-xl border-2 bg-white px-4 text-xl font-black outline-none focus:border-[#800000] ${error ? 'border-red-500' : 'border-black/10'}`} />
    {error&&<span className="mt-1 block text-sm font-bold text-red-700">{error}</span>}
  </label>;
}

function ProcessCard({ process, onStart, infoOpen, onToggleInfo }) {
  const Icon = groupIcons[process.group] || Check;
  const completed = process.status === 'completed';
  const inProgress = process.status === 'in_progress';
  const locked = process.status === 'locked';
  const action = completed ? 'Ansehen' : inProgress ? 'Fortsetzen' : locked ? 'Noch nicht möglich' : 'Starten';
  return <div className={`rounded-2xl border-2 p-3 ${completed ? 'border-emerald-300 bg-emerald-50 text-emerald-950' : inProgress ? 'border-amber-300 bg-amber-50 text-amber-950' : locked ? 'border-black/10 bg-black/[.035] text-black/45' : 'border-black/10 bg-white'}`}>
    <div className="flex items-start gap-3">
      <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${completed ? 'bg-emerald-600 text-white' : inProgress ? 'bg-amber-400 text-amber-950' : locked ? 'bg-black/10' : 'bg-[#800000] text-white'}`}>
        {completed ? <CheckCircle2 size={23}/> : locked ? <LockKeyhole size={22}/> : <Icon size={22}/>} 
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <div><span className="text-xs font-black uppercase tracking-wide opacity-50">{process.group}</span><h4 className="font-black sm:text-lg">{process.title}</h4></div>
          <button type="button" onClick={onToggleInfo} className="flex min-h-11 min-w-11 items-center justify-center rounded-full hover:bg-black/5" aria-label={`Information zu ${process.title}`} aria-expanded={infoOpen}><CircleHelp size={21}/></button>
        </div>
        {infoOpen&&<div className="mt-2 rounded-xl bg-black/[.055] p-3 text-sm font-bold">{process.description}</div>}
        {completed&&process.completedAt&&<div className="mt-2 text-sm opacity-65">Erledigt {dateTime(process.completedAt)}{process.completedBy ? ` · ${process.completedBy}` : ''}</div>}
        {locked&&<div className="mt-2 text-sm font-bold">Vorherige Pflichtschritte fehlen noch.</div>}
      </div>
    </div>
    {onStart&&<button type="button" disabled={locked} onClick={()=>onStart(process)} className={`mt-3 min-h-11 w-full rounded-xl px-4 font-black sm:ml-14 sm:w-auto ${completed ? 'border-2 border-emerald-700 bg-white text-emerald-800' : inProgress ? 'bg-amber-400 text-amber-950' : 'bg-[#800000] text-white'} disabled:bg-black/10 disabled:text-black/35`}>{action}</button>}
  </div>;
}

export default function TagesabschlussV2Modal({ branch, businessDate, context: initialContext, initialDraft: draftAtOpen, saveDraft, closeDraft, loadContext, verifyPin, saveDailyMetrics, saveSafeCount, finalizeDay, onComplete, onStartProcess, onClose, calculateCash, demoMode = false, wizardEnabled = false }) {
  const [initialDraft] = useState(draftAtOpen);
  const restored = initialDraft?.state || {};
  const canAdoptNewFlow = ['report', 'safe-access'].includes(initialDraft?.stage)
    && restored.canOpenDepositSafe == null && !restored.localProcessStates?.['bank-booking']
    && !restored.localProcessStates?.['bank-preparation'] && !restored.localProcessStates?.['safe-movement'];
  const [deferredSafeAccess, setDeferredSafeAccess] = useState(() => wizardEnabled && usesDeferredSafeAccess(branch)
    && (!initialDraft || restored.deferredSafeAccess === true || canAdoptNewFlow));
  const [stepByStep, setStepByStep] = useState(restored.stepByStep === true);
  const isWizard = wizardEnabled && !stepByStep;
  const directSafeBagAccess = deferredSafeAccess && branch === 'Münster';
  const [safeCountInput, setSafeCountInput] = useState(restored.safeCountInput || {});
  const [safeBagDraft, setSafeBagDraft] = useState(restored.safeBagDraft || null);
  const [exceptionReason, setExceptionReason] = useState(restored.exceptionReason || '');
  const [switchingView, setSwitchingView] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const [openInfo, setOpenInfo] = useState('');
  const [stage, setStage] = useState(loadContext ? 'loading' : 'report');
  const [dayCloseContext, setDayCloseContext] = useState(null);
  const [contextError, setContextError] = useState('');
  const [report, setReport] = useState(restored.report || emptyReport);
  const [reportData, setReportData] = useState(restored.reportData || null);
  const [errors, setErrors] = useState({});
  const [canOpenDepositSafe, setCanOpenDepositSafe] = useState(restored.canOpenDepositSafe ?? null);
  const [activeProcess, setActiveProcess] = useState(restored.activeProcess || '');
  const [manualBanknoteCounts, setManualBanknoteCounts] = useState(restored.manualBanknoteCounts || {});
  const [localProcessStates, setLocalProcessStates] = useState(restored.localProcessStates || {});
  const [safeTargetInput, setSafeTargetInput] = useState(restored.safeTargetInput || '');
  const [safeTargetCents, setSafeTargetCents] = useState(restored.safeTargetCents ?? null);
  const [safeTargetError, setSafeTargetError] = useState('');
  const [finalSafeCount, setFinalSafeCount] = useState(restored.finalSafeCount || null);
  const [persistedFinalSafeCount, setPersistedFinalSafeCount] = useState(restored.persistedFinalSafeCount || null);
  const [finalized, setFinalized] = useState(false);
  const [draftBusy, setDraftBusy] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [completedOpen, setCompletedOpen] = useState(false);
  const [closeError, setCloseError] = useState('');
  const continueAfterDailyMetrics = useCallback((deferred) => {
    if (deferred) {
      setActiveProcess('bank-booking-info');
      setStage('process');
    } else setStage('safe-access');
  }, []);
  useEffect(() => {
    // Completing the day updates the surrounding overview and therefore gives
    // this still-open modal new callback identities. Never reload the now
    // immutable business day and replace the success screen with a 409 error.
    if (!loadContext || finalized) return undefined;
    let active = true;
    setContextError('');
    loadContext().then((loaded) => {
      if (!active) return;
      const blockers = [];
      if (loaded.activeOpenings?.length) blockers.push('Es sind noch aktive Kassenschichten vorhanden.');
      if (!loaded.closings?.length) blockers.push('Es wurde noch keine Kasse abgerechnet.');
      if (blockers.length) {
        const missing = loaded.missingSafeChecks?.map((check) => SAFE_CHECK_LABELS[check]);
        if (missing?.length) blockers.push('Offene Tresorkontrollen: ' + missing.join(', ') + '.');
        throw new Error(blockers.join(' '));
      }
      setDayCloseContext(loaded);
      if (loaded.finalSafeCount && !initialDraft?.state?.finalSafeCount) {
        setFinalSafeCount(loaded.finalSafeCount);
        setPersistedFinalSafeCount(loaded.finalSafeCount);
        setSafeTargetCents(loaded.finalSafeCount.eurocontrolTotalCents);
        setSafeTargetInput(loaded.finalSafeCount.eurocontrolTotalCents == null ? '' : String(loaded.finalSafeCount.eurocontrolTotalCents / 100));
      }
      if (!initialDraft && loaded.dailyMetrics) setReportData(loaded.dailyMetrics);
      if (loaded.missingSafeChecks?.length) setStage('prerequisites');
      else if (initialDraft) setStage('resume');
      else if (loaded.dailyMetrics) continueAfterDailyMetrics(wizardEnabled && usesDeferredSafeAccess(branch));
      else setStage('report');
    }).catch((failure) => {
      if (!active) return;
      setContextError(failure.message);
      setStage('load-error');
    });
    return () => { active = false; };
  }, [branch, continueAfterDailyMetrics, finalized, initialDraft, loadContext, wizardEnabled]);
  const dayRevision = dayCloseContext?.dayRevision;
  const draftNeedsReview = Boolean(initialDraft && restored.dayRevision !== dayRevision);
  const draftState = useMemo(()=>({ report,reportData,canOpenDepositSafe,activeProcess,manualBanknoteCounts,localProcessStates,safeTargetInput,safeTargetCents,finalSafeCount,persistedFinalSafeCount,dayRevision,deferredSafeAccess,stepByStep,safeCountInput,safeBagDraft,exceptionReason }),[safeBagDraft,deferredSafeAccess,stepByStep,safeCountInput,exceptionReason,activeProcess,canOpenDepositSafe,dayRevision,finalSafeCount,localProcessStates,manualBanknoteCounts,persistedFinalSafeCount,report,reportData,safeTargetCents,safeTargetInput]);
  const draftSave = useWorkflowDraftAutosave({ enabled: !demoMode&&!finalized&&!['loading','load-error','resume','prerequisites'].includes(stage), initialDraft, stage, state: draftState, saveDraft });
  const switchView = async (event) => {
    const menu = event.currentTarget.closest('details');
    setSwitchingView(true);
    setCloseError('');
    try {
      if (!demoMode) await draftSave.flush();
      setStepByStep((current) => !current);
      if (menu) menu.open = false;
    } catch (failure) {
      setCloseError("Die Ansicht konnte nicht gewechselt werden: " + failure.message);
    } finally { setSwitchingView(false); }
  };
  const closeSafely = useCallback(async () => {
    if (draftBusy || finalizing) return;
    if (demoMode) return onClose();
    if (finalized) return onClose();
    setCloseError('');
    try { await draftSave.flush(); onClose(); }
    catch (failure) { setCloseError(`Der Zwischenstand konnte nicht gespeichert werden: ${failure.message}`); }
  }, [demoMode, draftBusy, draftSave.flush, finalized, finalizing, onClose]);
  useEffect(() => {
    const close = (event) => { if (event.key === 'Escape') void closeSafely(); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [closeSafely]);
  useEffect(() => {
    if (stage !== 'process' || activeProcess !== 'bank-booking-info') return undefined;
    const timer = window.setTimeout(() => setActiveProcess('bank-booking'), 2600);
    return () => window.clearTimeout(timer);
  }, [activeProcess, stage]);
  const fallbackContext=initialContext||{};
  const [calculationSeed,setCalculationSeed]=useState(null);
  const context=calculationSeed||fallbackContext;
  const depositSafeCounted = !deferredSafeAccess && canOpenDepositSafe === true;
  const useDrawerBanknotes = deferredSafeAccess || canOpenDepositSafe === false;
  const banknoteCounts = useDrawerBanknotes && context.individualCashBanknotes ? context.individualCashBanknotes : manualBanknoteCounts;
  const calculationPayload=useMemo(()=>({report,reportData,banknoteCounts,safeTargetInput}),[banknoteCounts,report,reportData,safeTargetInput]);
  const {calculation:serverCalculation,error:calculationError}=useCashCalculation({calculate:calculateCash,workflow:'day-close',payload:calculationPayload,enabled:Boolean(calculateCash),initialValue:null});
  useEffect(()=>{
    const base = serverCalculation?.base;
    if (base) setCalculationSeed((current)=>JSON.stringify(current) === JSON.stringify(base) ? current : base);
  },[serverCalculation]);
  const bankCalculation=serverCalculation?.bank||{counts:{},finalCounts:{},banknoteTotalCents:0,valid:false};
  const finalCalculationReady = !wizardEnabled || bankCalculation.valid;
  const safeBagExpected = wizardEnabled && bankCalculation.bookingTotalCents > 0;
  const safeBagCounts = safeBagDraft?.counts || {};
  const safeBagChecked = safeBagExpected && safeBagDraft?.confirmed === true
    && safeBagCountMatches(safeBagCounts, bankCalculation.bookingTotalCents);
  const safeBagAvailable = branch === 'Münster' || canOpenDepositSafe === true;
  const safeBagPending = safeBagExpected && (!safeBagAvailable || safeBagDraft?.unavailable === true);
  const needsSafeBagCheck = safeBagExpected && !safeBagChecked && !safeBagPending;
  const bookingCompleted = localProcessStates['bank-booking']?.status === 'completed';
  const enrichedContext = useMemo(() => ({
    ...context,
    bankPayoutCents: bookingCompleted ? bankCalculation.bookingTotalCents : (reportData?.eurocontrolBankCents ?? context.bankPayoutCents),
    bankPayoutStatus: bookingCompleted ? 'final' : 'provisional',
    eurocontrolSafeTargetCents: safeTargetCents,
    latestSafeCount: finalSafeCount || context.latestSafeCount,
    processStates: {
      ...context.processStates,
      ...localProcessStates,
      ...(reportData ? { 'daily-report': { status: 'completed' } } : {}),
      ...(useDrawerBanknotes ? {
        'bank-preparation': {
          status: 'completed',
          description: 'Die App stellt die Stückelung automatisch aus den Einzelkassen bereit.',
        },
      } : {}),
    },
  }), [bankCalculation.bookingTotalCents, bookingCompleted, context, finalSafeCount, localProcessStates, reportData, safeTargetCents, useDrawerBanknotes]);
  const model = useMemo(() => buildDayCloseV2ViewModel(enrichedContext), [enrichedContext]);
  const openProcesses = model.processes.filter((process) => process.status !== 'completed');
  const completedProcesses = model.processes.filter((process) => process.status === 'completed');
  const recommendedProcess = openProcesses.find((process) => process.status === 'in_progress')
    || openProcesses.find((process) => process.status === 'open');
  useEffect(() => {
    if (!isWizard || stage !== 'dashboard' || !recommendedProcess) return;
    const id = recommendedProcess.id;
    if (id === 'daily-report') {
      setStage('report');
      return;
    }
    if (id === 'safe-movement' && deferredSafeAccess && canOpenDepositSafe === null) {
      setStage('safe-arrival');
      return;
    }
    setActiveProcess(id === 'bank-booking' ? 'bank-booking-info' : id);
    setStage('process');
  }, [canOpenDepositSafe, deferredSafeAccess, isWizard, recommendedProcess, stage]);
  const safe = model.summary.latestSafeCount;
  const bankFinal = model.summary.bankPayoutStatus === 'final';

  const updateReport = (event) => setReport((current) => ({ ...current, [event.target.name]: event.target.value }));
  const submitReport = async (event) => {
    event.preventDefault();
    let result;
    try { result=(await calculateCash('day-close',{report,banknoteCounts,safeTargetInput})).report; }
    catch(failure){setErrors({form:failure.message});return;}
    setErrors(result.errors);
    if (!result.valid) return;
    try {
      if (!demoMode) {
        if (!saveDailyMetrics) throw new Error('Das Speichern der Tageswerte ist nicht verbunden.');
        await saveDailyMetrics(result.data);
      }
      setReportData(result.data);
    } catch (failure) {
      setErrors({ form: failure.message });
      return;
    }
    setSafeTargetInput('');
    setSafeTargetCents(null);
    setSafeTargetError('');
    setFinalSafeCount(null);
    setPersistedFinalSafeCount(null);
    setLocalProcessStates((current) => {
      const { 'bank-booking': _booking, 'safe-movement': _movement, 'final-safe-count': _count, ...rest } = current;
      return rest;
    });
    if (deferredSafeAccess) setCanOpenDepositSafe(null);
    setSafeBagDraft(null);
    setSafeCountInput({});
    setExceptionReason('');
    continueAfterDailyMetrics(deferredSafeAccess);
  };

  const startSafeMovement = () => {
    setActiveProcess('safe-movement');
    setStage('process');
  };

  const arriveAtSafe = () => {
    if (directSafeBagAccess) {
      setCanOpenDepositSafe(true);
      startSafeMovement();
    } else setStage('safe-access');
  };

  const chooseSafeAccess = (value) => {
    setSafeBagDraft(null);
    setCanOpenDepositSafe(value);
    if (deferredSafeAccess) {
      if (value) setStage('safe-timer');
      else startSafeMovement();
      return;
    }
    setSafeTargetInput('');
    setSafeTargetCents(null);
    setSafeTargetError('');
    setFinalSafeCount(null);
    setPersistedFinalSafeCount(null);
    setLocalProcessStates((current) => {
      const { 'bank-preparation': _preparation, 'bank-booking': _booking, 'safe-movement': _movement, 'final-safe-count': _count, ...rest } = current;
      return rest;
    });
    setStage('dashboard');
  };

  const startProcess = (process) => {
    if (wizardEnabled && process.status === 'completed') return;
    if (process.id === 'safe-movement' && deferredSafeAccess && canOpenDepositSafe === null) {
      setStage('safe-arrival');
      return;
    }
    if (process.id === 'bank-booking') {
      setActiveProcess('bank-booking-info');
      setStage('process');
      return;
    }
    if (['bank-preparation', 'bank-booking', 'safe-movement', 'final-safe-count', 'finalize'].includes(process.id)) {
      setActiveProcess(process.id);
      setStage('process');
      return;
    }
    onStartProcess?.(process);
  };

  const updateBanknoteCount = (denomination, value) => {
    const digits = String(value).replace(/\D/g, '');
    setManualBanknoteCounts((current) => ({ ...current, [denomination]: digits ? Number(digits) : 0 }));
  };

  const finishPreparation = () => {
    if (canOpenDepositSafe) setLocalProcessStates((current) => {
      const { 'bank-booking': _booking, ...rest } = current;
      return { ...rest, 'bank-preparation': { status: 'completed' } };
    });
    setStage('dashboard');
    setActiveProcess('');
  };

  const finishBooking = async (unavailable = false) => {
    let checked;
    try { checked=await calculateCash('day-close',calculationPayload); }
    catch(failure){setSafeTargetError(failure.message);return;}
    if (wizardEnabled && !checked.bank.valid) {
      setSafeTargetError('Die aktuelle Stückelung passt nicht zum Buchungsbetrag.');
      return;
    }
    const parsed = unavailable === true ? null : checked.safeTargetCents;
    if (unavailable !== true && !Number.isInteger(parsed)) {
      setSafeTargetError('Bitte Tresor-SOLL eingeben.');
      return;
    }
    setSafeTargetError('');
    setSafeTargetCents(parsed);
    setSafeBagDraft(null);
    setLocalProcessStates((current) => {
      const { 'safe-movement': _movement, 'final-safe-count': _count, ...rest } = current;
      return { ...rest, 'bank-booking': { status: 'completed', completedAt: new Date().toISOString() } };
    });
    setStage(deferredSafeAccess ? 'safe-arrival' : 'dashboard');
    setActiveProcess('');
  };

  const finishMovement = () => {
    setLocalProcessStates((current) => {
      const { 'final-safe-count': _count, ...rest } = current;
      return { ...rest, 'safe-movement': { status: 'completed', completedAt: new Date().toISOString() } };
    });
    setStage('dashboard');
    setActiveProcess('');
  };

  const finishSafeCount = (result) => {
    const completedAt = new Date().toISOString();
    setFinalSafeCount({ ...result, completedAt, countType: 'closing' });
    setLocalProcessStates((current) => ({ ...current, 'final-safe-count': { status: 'completed', completedAt } }));
    setStage('dashboard');
    setActiveProcess('');
  };

  const finalizeV2 = async ({ firstPin, secondPin, closeException }) => {
    if (!finalCalculationReady) throw new Error('Das gebuchte Bar an Bank konnte noch nicht geprüft werden.');
    if (needsSafeBagCheck) throw new Error('Bestätigt zuerst die SafeBag-Kontrolle.');
    if (demoMode) {
      const completed = finalizeDayCloseDemo({ reportData, calculation:bankCalculation, safeCount:finalSafeCount });
      setFinalized(true);
      return completed;
    }
    if (!verifyPin || !saveSafeCount || !finalizeDay || !dayCloseContext) {
      throw new Error('Der verbindliche Abschluss ist in dieser Vorschau nicht verbunden.');
    }
    let draftRevision;
    try {
      ({ revision: draftRevision } = await draftSave.flush());
    } catch (failure) {
      if (failure.status !== 409 || !persistedFinalSafeCount) throw failure;
      const completed = await finalizeDay({ safeCountId: persistedFinalSafeCount.id });
      setFinalized(true);
      onComplete?.(completed);
      return { report: completed, approvals: completed.approvals };
    }
    const first = await verifyPin(firstPin);
    const second = await verifyPin(secondPin, { excludeEmployeeId: first.id });
    let savedSafeCount = persistedFinalSafeCount;
    let createdSafeCount = false;
    if (!savedSafeCount) {
      savedSafeCount = await saveSafeCount({
        countType: 'closing',
        dayCloseWorkflow: true,
        dayRevision,
        previousSafeCountId: dayCloseContext.finalSafeCount?.id ?? null,
        mode: 'full_count',
        repeatClosingConfirmed: Boolean(dayCloseContext.finalSafeCount),
        looseMoneyCents: finalSafeCount.looseMoneyCents,
        coinRollCounts: finalSafeCount.rollCounts,
        banknoteCounts: finalSafeCount.noteCounts,
        eurocontrolTotalCents: safeTargetCents,
        eurocontrolUnavailable: safeTargetCents === null,
        counterProofToken: first.proofToken,
        recorderProofToken: second.proofToken,
      });
      createdSafeCount = true;
    }
    let finalized;
    try {
      finalized = await finalizeDay({
        dayRevision,
        draftRevision,
        safeCountId: savedSafeCount.id,
        closeException,
        eurocontrolCashTotalCents: reportData.eurocontrolBankCents,
        looseChangePayoutConfirmed: true,
        additionalSafeSkimConfirmed: true,
        bankPayoutConfirmed: true,
        depositSafeOpened: wizardEnabled ? safeBagChecked : depositSafeCounted,
        safeBagBanknoteCounts: safeBagChecked
          ? Object.fromEntries(Object.entries(safeBagCounts).map(([unit, quantity]) => [unit, Number(quantity)]))
          : undefined,
        physicalBanknoteCounts: !wizardEnabled && depositSafeCounted
          ? Object.fromEntries(Object.entries(bankCalculation.finalCounts).map(([euro, quantity]) => [Number(euro) * 100, quantity]))
          : undefined,
        safeBagConfirmed: true,
        workflowVersion: 'v2',
        dailyMetrics: {
          dailyRevenueCents: reportData.dailyRevenueCents,
          customerCount: reportData.customerCount,
          averageReceiptCents: reportData.averageReceiptCents,
          eurocontrolBankCents: reportData.eurocontrolBankCents,
        },
        approvalProofTokens: [first.proofToken, second.proofToken],
      });
    } catch (failure) {
      if (createdSafeCount) setPersistedFinalSafeCount(savedSafeCount);
      throw failure;
    }
    const approvals = [{ id: first.id, name: first.name }, { id: second.id, name: second.name }];
    setFinalized(true);
    onComplete?.(finalized);
    return { report: finalized, approvals };
  };

  const discardDraft = async () => {
    setDraftBusy(true);
    setContextError('');
    try {
      await closeDraft?.('discarded', Number(initialDraft.revision));
      setReport(emptyReport);
      setReportData(dayCloseContext?.dailyMetrics || null);
      setCanOpenDepositSafe(null);
      setActiveProcess('');
      setManualBanknoteCounts({});
      setLocalProcessStates({});
      setSafeTargetInput('');
      setSafeTargetCents(null);
      setFinalSafeCount(dayCloseContext?.finalSafeCount || null);
      setPersistedFinalSafeCount(dayCloseContext?.finalSafeCount || null);
      setFinalized(false);
      setSafeBagDraft(null);
      setSafeCountInput({});
      setExceptionReason('');
      setStepByStep(false);
      const deferred = wizardEnabled && usesDeferredSafeAccess(branch);
      setDeferredSafeAccess(deferred);
      if (dayCloseContext?.dailyMetrics) continueAfterDailyMetrics(deferred);
      else setStage('report');
    } catch (failure) { setContextError(failure.message); }
    finally { setDraftBusy(false); }
  };

  return <div className="fixed inset-0 z-[115] flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-5" role="dialog" aria-modal="true" aria-labelledby="day-close-v2-title">
    <section className="flex max-h-[100dvh] w-full max-w-6xl flex-col overflow-hidden rounded-t-3xl bg-[#f7f4ef] text-black shadow-2xl sm:max-h-[94dvh] sm:rounded-3xl">
      <header className="flex items-center justify-between bg-[#800000] px-5 py-4 text-white">
        <div><div className="text-xs font-bold uppercase tracking-[.2em] text-white/65">Tageskassenabrechnung</div><h2 id="day-close-v2-title" className="text-2xl font-black">Tagesabrechnung</h2></div>
        <div className="flex items-center gap-1">
          {wizardEnabled&&!finalized&&['report','safe-access','safe-arrival','safe-timer','dashboard','process'].includes(stage)&&
            <details className="relative">
              <summary aria-label="Weitere Optionen" className="flex min-h-11 min-w-11 cursor-pointer list-none items-center justify-center rounded-full text-xl hover:bg-white/10">⋯</summary>
              <button type="button" disabled={switchingView || finalizing} onClick={switchView} className="absolute right-0 z-30 min-h-11 w-52 rounded-xl bg-white px-3 text-left text-sm font-bold text-black shadow-xl">
                {isWizard ? 'Zur Schritt-für-Schritt-Ansicht' : 'Im Wizard fortsetzen'}
              </button>
            </details>}
          <button type="button" onClick={closeSafely} className="flex min-h-11 min-w-11 items-center justify-center rounded-full hover:bg-white/10" aria-label="Schließen"><X/></button>
        </div>
      </header>

      <div className="overflow-y-auto p-4 sm:p-6">
        {closeError&&<div role="alert" className="mb-4 rounded-xl border-2 border-red-300 bg-red-50 p-3 font-bold text-red-800">{closeError}</div>}
        {stage!=='resume'&&!['loading','load-error','prerequisites'].includes(stage)&&<WorkflowDraftStatus status={draftSave.status} lastSavedAt={draftSave.lastSavedAt}/>}
        <div className="mb-5 flex flex-wrap gap-2 text-xs font-bold"><span className="rounded-full bg-white px-3 py-1.5">Filiale: {branch}</span><span className="rounded-full bg-white px-3 py-1.5">Geschäftstag: {businessDate}</span></div>

        {stage==='loading'&&<div className="py-16 text-center"><RefreshCw className="mx-auto animate-spin text-[#800000]" size={52}/><p className="mt-4 font-bold">Geschäftstag wird geladen …</p></div>}
        {stage==='load-error'&&<div className="mx-auto max-w-2xl rounded-2xl border-2 border-red-300 bg-red-50 p-5 text-center font-bold text-red-800">{contextError}</div>}
        {stage==='prerequisites'&&<div className="mx-auto max-w-2xl rounded-2xl border-2 border-amber-300 bg-amber-50 p-5">
          <h3 className="text-xl font-black">Für den regulären Abschluss fehlen Tresorkontrollen</h3>
          <ul className="mt-3 list-disc pl-6">
            {dayCloseContext.missingSafeChecks.map((check)=><li key={check}>{SAFE_CHECK_LABELS[check]}</li>)}
          </ul>
          <p className="mt-3">Holt die Kontrollen nach, wenn das möglich ist. Wenn sie sich nicht nachholen lassen, könnt ihr den Ausnahmeabschluss vorbereiten.</p>
          <div className="mt-5 flex flex-wrap gap-3">
            <button type="button" onClick={closeSafely} className="min-h-11 rounded-xl border border-amber-800 px-4 font-black">Zurück</button>
            <button type="button" onClick={()=>{
              if (initialDraft) setStage('resume');
              else if (dayCloseContext.dailyMetrics) continueAfterDailyMetrics(deferredSafeAccess);
              else setStage('report');
            }} className="min-h-11 rounded-xl bg-[#800000] px-4 font-black text-white">Ausnahmeabschluss vorbereiten</button>
          </div>
        </div>}
        {stage==='resume'&&<WorkflowDraftResume
          title="Tagesabschluss"
          description={draftNeedsReview ? 'Die Abrechnungsdaten haben sich geändert. Bitte prüft die Tageswerte und bestätigt die Abschlussschritte erneut.' : activeProcess || 'angefangener Ablauf'}
          savedAt={initialDraft.savedAt}
          busy={draftBusy}
          onDiscard={discardDraft}
          onContinue={() => {
            if (!draftNeedsReview) {
              if (!wizardEnabled && restored.deferredSafeAccess) {
                if (restored.localProcessStates?.['bank-booking']?.status === 'completed') {
                  setCanOpenDepositSafe(false);
                  setStage('dashboard');
                } else {
                  setCanOpenDepositSafe(null);
                  setStage(restored.reportData ? 'safe-access' : 'report');
                }
                return;
              }
              if (deferredSafeAccess && canAdoptNewFlow && !restored.deferredSafeAccess && initialDraft.stage === 'safe-access') {
                if (reportData) continueAfterDailyMetrics(true);
                else setStage('report');
                return;
              }
              setStage(initialDraft.stage);
              return;
            }
            setReportData(null);
            setCanOpenDepositSafe(null);
            setActiveProcess('');
            setLocalProcessStates({});
            setSafeTargetInput('');
            setSafeTargetCents(null);
            setFinalSafeCount(null);
            setPersistedFinalSafeCount(null);
            setSafeBagDraft(null);
            setSafeCountInput({});
            setExceptionReason('');
            setStage('report');
          }}
        />}

        {stage==='report'&&<form onSubmit={submitReport} className="mx-auto max-w-3xl">
          <div className="text-center"><Monitor className="mx-auto text-[#800000]" size={48}/><h3 className="mt-3 text-2xl font-black sm:text-3xl">Tageswerte erfassen</h3><p className="mt-2 text-black/60">Öffne den Filialbericht in EuroControl.</p></div>
          <div className="mt-5 rounded-2xl border-2 border-amber-300 bg-amber-50 p-4 text-amber-950">
            <strong className="block text-lg">In die Signal-Gruppe senden:</strong>
            <span className="mt-1 block">{branch} · Tagesumsatz · Kundenanzahl · Durchschnittsbon</span>
          </div>
          {errors.form&&<div role="alert" className="mt-5 rounded-xl border-2 border-red-300 bg-red-50 p-4 font-bold text-red-800">{errors.form}</div>}
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <Field label="Tagesumsatz" name="dailyRevenue" value={report.dailyRevenue} error={errors.dailyRevenue} onChange={updateReport}/>
            <Field label="Kundenanzahl" name="customerCount" value={report.customerCount} error={errors.customerCount} onChange={updateReport} integer/>
            <Field label="Durchschnittsbon" name="averageReceipt" value={report.averageReceipt} error={errors.averageReceipt} onChange={updateReport}/>
            <Field label="Bar an Bank laut Filialbericht" name="eurocontrolBank" value={report.eurocontrolBank} error={errors.eurocontrolBank} onChange={updateReport}/>
          </div>
          <button type="submit" className="mt-6 min-h-14 w-full rounded-xl bg-[#800000] px-5 text-lg font-black text-white">Werte speichern</button>
        </form>}

        {stage==='safe-arrival'&&<div className="mx-auto max-w-3xl text-center">
          <Landmark className="mx-auto text-[#800000]" size={54}/>
          <h3 className="mt-3 text-2xl font-black sm:text-3xl">Am PC seid ihr fertig. Geht jetzt zum Tresor.</h3>
          <button type="button" onClick={arriveAtSafe} className="mt-6 min-h-14 w-full rounded-xl bg-[#800000] px-5 font-black text-white">Wir sind am Tresor</button>
        </div>}

        {stage==='safe-access'&&<div className="mx-auto max-w-3xl text-center">
          <Landmark className="mx-auto text-[#800000]" size={54}/><h3 className="mt-3 text-2xl font-black sm:text-3xl">Könnt ihr den Einwurftresor öffnen?</h3>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <button type="button" onClick={()=>chooseSafeAccess(true)} className="min-h-36 rounded-2xl border-2 border-emerald-500 bg-emerald-50 p-5 text-left text-emerald-950"><strong className="text-2xl">Ja</strong><span className="mt-2 block">{deferredSafeAccess ? 'Startet das Zeitschloss am Einwurftresor.' : 'Das Geld wird physisch gezählt.'}</span></button>
            <button type="button" onClick={()=>chooseSafeAccess(false)} className="min-h-36 rounded-2xl border-2 border-amber-400 bg-amber-50 p-5 text-left text-amber-950"><strong className="text-2xl">Nein</strong><span className="mt-2 block">{deferredSafeAccess ? 'Führt die Tresorbewegung aus. Die SafeBag-Kontrolle bleibt offen.' : 'Die App stellt die Stückelung aus den Kassen bereit.'}</span></button>
          </div>
          {!deferredSafeAccess&&<button type="button" onClick={()=>setStage('report')} className="mt-5 min-h-11 rounded-xl px-5 font-bold text-black/60">← Tageswerte ändern</button>}
        </div>}

        {stage==='safe-timer'&&<div className="mx-auto max-w-3xl text-center">
          <LockKeyhole className="mx-auto text-[#800000]" size={54}/>
          <h3 className="mt-3 text-2xl font-black sm:text-3xl">Ersten PIN am Einwurftresor eingeben</h3>
          <p className="mt-3 text-black/70">Das Zeitschloss läuft, während ihr die Tresorbewegung und die Abschlusszählung durchführt.</p>
          <button type="button" onClick={startSafeMovement} className="mt-6 min-h-14 w-full rounded-xl bg-[#800000] px-5 font-black text-white">Ersten PIN eingegeben</button>
          <button type="button" onClick={()=>chooseSafeAccess(false)} className="mt-3 min-h-11 px-4 font-bold text-black/60">Einwurftresor doch nicht verfügbar</button>
        </div>}

        {stage==='process'&&(activeProcess==='bank-preparation'||activeProcess==='bank-booking')&&<BarAnBankV2Process
          mode={activeProcess}
          canOpenDepositSafe={depositSafeCounted}
          counts={banknoteCounts}
          calculation={bankCalculation}
          safeTargetValue={safeTargetInput}
          safeTargetError={safeTargetError}
          onSafeTargetChange={(event)=>{setSafeTargetInput(event.target.value);setSafeTargetError('');}}
          onCountsChange={updateBanknoteCount}
          onSavePreparation={finishPreparation}
          onConfirmBooking={finishBooking}
          onReview={()=>{
            if (isWizard && depositSafeCounted) setActiveProcess('bank-preparation');
            else setStage(isWizard || deferredSafeAccess ? 'report' : 'dashboard');
          }}
          onBack={isWizard ? undefined : ()=>{setStage(deferredSafeAccess ? 'report' : 'dashboard');setActiveProcess('');}}
        />}

        {stage==='process'&&activeProcess==='bank-booking-info'&&<div className="mx-auto max-w-2xl py-10 text-center" role="status" aria-live="polite"><CircleHelp className="mx-auto text-[#800000]" size={68}/><h3 className="mt-5 text-2xl font-black sm:text-3xl">Hinweis zur BaB-Buchung</h3><p className="mt-5 rounded-2xl border-2 border-[#800000]/20 bg-white p-6 text-xl font-black leading-relaxed">{BANK_BOOKING_INFO_TEXT}</p><p className="mt-4 text-sm font-bold text-black/45">Die Stückelungen werden automatisch geöffnet …</p></div>}


        {stage==='process'&&(activeProcess==='safe-movement'||activeProcess==='final-safe-count')&&<TresorabschlussV2Process
          calculateCash={calculateCash}
          mode={activeProcess}
          transferCents={bankCalculation.safeTransferCents}
          safeTargetCents={safeTargetCents}
          fixedDrawerCents={context.fixedDrawerCents ?? 50000}
          littleBerthaCents={context.littleBerthaCents ?? 100000}
          onConfirmMovement={finishMovement}
          onSaveCount={finishSafeCount}
          value={safeCountInput}
          onChange={setSafeCountInput}
          onBack={isWizard ? undefined : ()=>{setStage('dashboard');setActiveProcess('');}}
        />}

        {stage==='process'&&activeProcess==='finalize'&&!finalCalculationReady&&<p role="status" className="py-10 text-center font-bold">
          {calculationError || 'Gebuchtes Bar an Bank wird geprüft …'}
        </p>}
        {stage==='process'&&activeProcess==='finalize'&&finalCalculationReady&&needsSafeBagCheck&&<TagesabschlussSafeBag
          bookedCents={bankCalculation.bookingTotalCents}
          counts={safeBagCounts}
          setCounts={(update)=>setSafeBagDraft((current)=>({ counts: update(current?.counts || {}) }))}
          timedAccess={deferredSafeAccess && !directSafeBagAccess}
          onUnavailable={deferredSafeAccess && !directSafeBagAccess ? ()=>setSafeBagDraft({ unavailable: true }) : undefined}
          onConfirm={()=>{
            if (safeBagCountMatches(safeBagCounts, bankCalculation.bookingTotalCents))
              setSafeBagDraft({ counts: safeBagCounts, confirmed: true });
          }}
        />}

        {stage==='process'&&activeProcess==='finalize'&&finalCalculationReady&&!needsSafeBagCheck&&<TagesabschlussV2Finalize
          key={String(isWizard)}
          demoMode={demoMode}
          reportData={reportData}
          calculation={bankCalculation}
          safeCount={finalSafeCount}
          closingCount={context.closingCount}
          missingSafeChecks={dayCloseContext?.missingSafeChecks}
          safeTargetCents={safeTargetCents}
          openSafeDifference={dayCloseContext?.openSafeDifference}
          guidedClose={wizardEnabled}
          safeBagStatus={safeBagPending ? 'pending' : safeBagChecked ? 'checked' : 'not-needed'}
          reason={exceptionReason}
          onReasonChange={setExceptionReason}
          onSubmittingChange={setFinalizing}
          onFinalize={finalizeV2}
          onBack={isWizard ? undefined : ()=>{setStage('dashboard');setActiveProcess('');}}
        />}

        {stage==='dashboard'&&!isWizard&&<>
        {!deferredSafeAccess&&(!wizardEnabled||!bookingCompleted)&&<div className={`mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 p-4 ${canOpenDepositSafe ? 'border-emerald-300 bg-emerald-50 text-emerald-950' : 'border-amber-300 bg-amber-50 text-amber-950'}`}>
          <div className="flex items-center gap-3"><Users/><div><strong className="block">Einwurftresor: {canOpenDepositSafe ? 'kann geöffnet werden' : 'kann nicht geöffnet werden'}</strong><span className="text-sm">{canOpenDepositSafe ? 'Spätere Stückelung durch physische Zählung.' : 'Spätere Stückelung aus den Einzelkassen.'}</span></div></div>
          <button type="button" onClick={()=>setStage('safe-access')} className="min-h-11 rounded-xl border-2 border-current px-4 font-black">Ändern</button>
        </div>}

        <div className="sticky top-0 z-10 rounded-2xl border-2 border-black/10 bg-[#f7f4ef]/95 p-3 shadow-sm backdrop-blur">
          <div className="flex flex-wrap items-center justify-between gap-3"><div><span className="text-xs font-black uppercase text-black/45">Fortschritt</span><strong className="ml-2">{model.progress.completed} von {model.progress.required} erledigt · {model.progress.percent} %</strong></div><button type="button" onClick={()=>setSummaryOpen((current)=>!current)} aria-expanded={summaryOpen} className="flex min-h-11 items-center gap-2 rounded-xl border-2 border-black/10 bg-white px-4 font-black">Tagesübersicht <ChevronDown className={`transition ${summaryOpen?'rotate-180':''}`} size={18}/></button></div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-black/10" role="progressbar" aria-label="Fortschritt der Tagesabrechnung" aria-valuenow={model.progress.percent} aria-valuemin="0" aria-valuemax="100"><div className="h-full bg-emerald-600" style={{width:`${model.progress.percent}%`}}/></div>
        </div>

        {summaryOpen&&<div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <SummaryCard label="Gesamt Bar an Bank" tone={bankFinal ? 'green' : 'amber'}><MoneyValue cents={model.summary.bankPayoutCents}/><span className="mt-1 block text-sm font-bold opacity-60">{bankFinal ? 'Verbindlich' : 'Vorläufig'}</span></SummaryCard>
          <SummaryCard label="Entnommenes Kleingeld"><MoneyValue cents={model.summary.looseChangeCents}/><span className="mt-1 block text-sm opacity-55">Aus {model.summary.closingCount} Kassen</span></SummaryCard>
          <SummaryCard label="Tresor IST"><MoneyValue cents={safe?.countedTotalCents} empty="Noch nicht gezählt"/><span className="mt-1 block text-sm opacity-55">{safe ? `${typeLabel(safe.countType)} · ${dateTime(safe.completedAt)}` : 'Keine Zählung vorhanden'}</span></SummaryCard>
          <SummaryCard label="Tresor SOLL"><MoneyValue cents={model.summary.eurocontrolSafeTargetCents}/><span className="mt-1 block text-sm opacity-55">{Number.isInteger(model.summary.eurocontrolSafeTargetCents) ? 'Aus EuroControl' : 'Noch nicht übertragen'}</span></SummaryCard>
        </div>
        }

        <div className="mt-6">
          {recommendedProcess&&<section><div className="mb-3 flex items-center gap-2"><Clock3 size={18} className="text-[#800000]"/><h3 className="text-lg font-black">Als Nächstes sinnvoll</h3></div><ProcessCard process={recommendedProcess} onStart={startProcess} infoOpen={openInfo===recommendedProcess.id} onToggleInfo={()=>setOpenInfo((current)=>current===recommendedProcess.id?'':recommendedProcess.id)}/></section>}
          {openProcesses.filter((process)=>process.id!==recommendedProcess?.id).length>0&&<section className="mt-6"><h3 className="mb-3 text-sm font-black uppercase tracking-wide text-black/45">Weitere offene Schritte</h3><div className="grid gap-3 md:grid-cols-2">{openProcesses.filter((process)=>process.id!==recommendedProcess?.id).map((process)=><ProcessCard key={process.id} process={process} onStart={startProcess} infoOpen={openInfo===process.id} onToggleInfo={()=>setOpenInfo((current)=>current===process.id?'':process.id)}/>)}</div></section>}
          {completedProcesses.length>0&&<section className="mt-6"><button type="button" onClick={()=>setCompletedOpen((current)=>!current)} className="flex min-h-11 w-full items-center justify-between rounded-xl border-2 border-emerald-300 bg-emerald-50 px-4 font-black text-emerald-900"><span>Erledigt · {completedProcesses.length}</span><ChevronDown className={`transition ${completedOpen?'rotate-180':''}`} size={18}/></button>{completedOpen&&<div className="mt-3 grid gap-3 md:grid-cols-2">{completedProcesses.map((process)=><ProcessCard key={process.id} process={process} onStart={wizardEnabled ? undefined : startProcess} infoOpen={openInfo===process.id} onToggleInfo={()=>setOpenInfo((current)=>current===process.id?'':process.id)}/>)}</div>}</section>}
        </div>

        </>}
      </div>
    </section>
  </div>;
}

