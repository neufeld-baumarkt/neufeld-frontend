import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ClipboardCheck, Landmark, ShieldCheck, X } from 'lucide-react';
import { formatEuroFromCents } from '../../lib/kasseneinzaehlung.mjs';
import { COIN_ROLLS, SAFE_NOTES, coinRollWarning, countTypeLabels } from '../../lib/tresorzaehlung.mjs';
import { useCashCalculation } from '../../lib/useCashCalculation';
import { useWorkflowDraftAutosave } from '../../lib/useWorkflowDraftAutosave';
import { WorkflowDraftResume, WorkflowDraftStatus } from './WorkflowDraftUi';

const TYPES = [
  { id: 'morning', title: 'Morgens', text: 'Abendstand des Vortags gemeinsam prüfen.' },
  { id: 'handover', title: 'Schichtübergabe', text: 'Tresor vollständig zählen und übergeben.' },
];

function CountRows({ items, counts, setCounts, refs, offset = 0, roll = false, amounts = {} }) {
  return <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{items.map((item, index) => {
    const amount = amounts?.[item.cents] || 0;
    const warning = roll && coinRollWarning(counts[item.cents]);
    const colors = warning === 'critical' ? 'border-red-400 bg-red-100' : warning === 'low' ? 'border-yellow-400 bg-yellow-100' : 'border-black/10 bg-white';
    return <label key={item.cents} className={`rounded-xl border p-3 text-sm font-black ${colors}`}>{item.label}{roll&&<span className="ml-2 text-xs text-black/45">Rolle = {formatEuroFromCents(item.rollValueCents)}</span>}
      <input ref={(node)=>{ refs.current[offset + index] = node; }} inputMode="numeric" value={counts[item.cents] ?? ''} onChange={(event)=>setCounts((current)=>({ ...current, [item.cents]: event.target.value.replace(/\D/g,'') }))} onKeyDown={(event)=>{ if(event.key==='Enter'){ event.preventDefault(); refs.current[offset + index + 1]?.focus(); } }} className="mt-2 min-h-12 w-full rounded-lg border-2 px-3 text-center text-xl outline-none focus:border-[#800000]" placeholder="0"/>
      <span className="mt-1 block text-right text-xs text-[#800000]">= {formatEuroFromCents(amount)}</span>
    </label>;
  })}</div>;
}

function PreviousRows({ count, checked, setChecked }) {
  const rows = [
    ['drawers', 'Kassenladen 1 + 2', count.fixedDrawerCents],
    ...(count.littleBerthaCents>0 ? [['little', 'Little Bertha', count.littleBerthaCents]] : []),
    ['loose', 'Loses Geld', count.looseMoneyCents],
    ...COIN_ROLLS.map((item)=>[`roll-${item.cents}`, `${item.label}-Rollen · ${count.coinRollCounts?.[item.cents] || 0} Stück`, (count.coinRollCounts?.[item.cents] || 0) * item.rollValueCents]),
    ...SAFE_NOTES.map((item)=>[`note-${item.cents}`, `${item.label}-Scheine · ${count.banknoteCounts?.[item.cents] || 0} Stück`, (count.banknoteCounts?.[item.cents] || 0) * item.cents]),
  ];
  return <div className="mt-5 overflow-hidden rounded-2xl border bg-white">{rows.map(([key,label,amount])=>{const fixed=key==='drawers'||key==='little';return <label key={key} className={`flex min-h-12 items-center gap-3 border-b px-4 py-2 last:border-0 ${fixed?'bg-black/[.03] text-black/55':'cursor-pointer'}`}><input type="checkbox" checked={fixed||Boolean(checked[key])} disabled={fixed} onChange={(event)=>setChecked((current)=>({ ...current, [key]:event.target.checked }))} className="h-5 w-5 accent-[#800000] disabled:opacity-100"/><span className="flex-1 font-bold">{label}</span>{fixed&&<span className="rounded-full bg-black/[.06] px-2 py-1 text-xs font-black">Festbestand</span>}<strong>{formatEuroFromCents(amount)}</strong></label>;})}</div>;
}

function Summary({ count }) {
  return <div className="grid gap-3 rounded-2xl bg-white p-4 sm:grid-cols-2"><div><span className="text-xs font-black uppercase text-black/40">Feste Kassenladen</span><strong className="block text-xl">{formatEuroFromCents(count.fixedDrawerCents)}</strong></div>{count.littleBerthaCents>0&&<div><span className="text-xs font-black uppercase text-black/40">Little Bertha</span><strong className="block text-xl">{formatEuroFromCents(count.littleBerthaCents)}</strong></div>}<div><span className="text-xs font-black uppercase text-black/40">Loses Geld</span><strong className="block text-xl">{formatEuroFromCents(count.looseMoneyCents)}</strong></div><div><span className="text-xs font-black uppercase text-black/40">Rollengeld</span><strong className="block text-xl">{formatEuroFromCents(count.rollTotalCents)}</strong></div><div><span className="text-xs font-black uppercase text-black/40">Scheine</span><strong className="block text-xl">{formatEuroFromCents(count.banknoteTotalCents)}</strong></div><div><span className="text-xs font-black uppercase text-black/40">Gesamtbestand</span><strong className="block text-2xl text-[#800000]">{formatEuroFromCents(count.countedTotalCents)}</strong></div>{count.eurocontrolTotalCents!=null&&<><div><span className="text-xs font-black uppercase text-black/40">EuroControl</span><strong className="block text-xl">{formatEuroFromCents(count.eurocontrolTotalCents)}</strong></div><div><span className="text-xs font-black uppercase text-black/40">Abweichung</span><strong className="block text-xl">{formatEuroFromCents(count.differenceCents,{signed:true})}</strong></div></>}</div>;
}

export default function TresorzaehlungsModal({ branch, loadContext, verifyPin, onComplete, onClose, initialType = '', forceNewClosing = false, initialDraft, saveDraft, closeDraft, calculateCash }) {
  const restored=initialDraft?.state||{};
  const restoredType=['morning','handover'].includes(restored.type)?restored.type:'';
  const [stage,setStage]=useState(initialDraft&&restoredType?'resume':'type'); const [type,setType]=useState(restoredType); const [mode,setMode]=useState(restored.mode||'full_count');
  const [context,setContext]=useState(null);
  const [loose,setLoose]=useState(restored.loose||''); const [rolls,setRolls]=useState(restored.rolls||{}); const [notes,setNotes]=useState(restored.notes||{}); const [eurocontrol,setEurocontrol]=useState(restored.eurocontrol||'');
  const [checked,setChecked]=useState(restored.checked||{}); const [pin,setPin]=useState(''); const [firstEmployee,setFirstEmployee]=useState(null);
  const [pendingHandover, setPendingHandover] = useState(null);
  const [busy,setBusy]=useState(false); const [error,setError]=useState(''); const [result,setResult]=useState(null); const refs=useRef([]);
  const settings=context?.settings || { fixedDrawerCents:50000, littleBerthaCents:100000 };
  const calculationPayload=useMemo(()=>({countType:type||'morning',looseMoney:loose,coinRollCounts:rolls,banknoteCounts:notes,eurocontrolTotal:eurocontrol}),[eurocontrol,loose,notes,rolls,type]);
  const {calculation:totals}=useCashCalculation({calculate:calculateCash,workflow:'safe-count',payload:calculationPayload,enabled:Boolean(type&&context),initialValue:{fixedDrawerCents:settings.fixedDrawerCents,littleBerthaCents:settings.littleBerthaCents,looseMoneyCents:0,rollTotalCents:0,banknoteTotalCents:0,countedTotalCents:settings.fixedDrawerCents+settings.littleBerthaCents,eurocontrolTotalCents:null,differenceCents:null}});
  const previous=context?.previousEvening; const labels=countTypeLabels(type);
  const requiredPreviousKeys=useMemo(()=>['loose',...COIN_ROLLS.map((item)=>`roll-${item.cents}`),...SAFE_NOTES.map((item)=>`note-${item.cents}`)],[]);
  const allPreviousChecked=requiredPreviousKeys.every((key)=>Boolean(checked[key]));
  const draftSave=useWorkflowDraftAutosave({enabled:Boolean(type&&!['resume','type','complete','first-pin','second-pin'].includes(stage)),initialDraft,stage,state:{type,mode,loose,rolls,notes,eurocontrol,checked,forceNewClosing},saveDraft});
  const closeSafely=useCallback(async()=>{if(busy)return;if(stage==='complete')return onClose();setError('');try{await draftSave.flush();onClose();}catch(failure){setError(`Der Zwischenstand konnte nicht gespeichert werden: ${failure.message}`);}},[busy,draftSave.flush,onClose,stage]);
  useEffect(()=>{const close=(event)=>{if(event.key==='Escape')void closeSafely();};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close);},[closeSafely]);
  const choose=async(chosen)=>{setBusy(true);setType(chosen);setError('');try{const payload=await loadContext(chosen);const loaded=payload.context;setContext(loaded);if(loaded.existingCount&&!(chosen==='closing'&&forceNewClosing)){setResult(loaded.existingCount);setStage('complete');return;}if(chosen==='morning'&&loaded.previousEvening&&loaded.previousEvening.denominationsCurrent!==false){setMode('confirmation');setStage('morning');return;}setMode('full_count');if(chosen==='morning')setError('Es liegt keine detaillierte Schlusszählung des Vortags vor. Deshalb ist heute eine vollständige Neuzählung erforderlich.');if(chosen==='closing'&&loaded.existingCount&&forceNewClosing)setError('Seit der letzten Abendzählung wurde noch eine Kasse abgerechnet. Deshalb ist eine neue, vollständig protokollierte Abendzählung erforderlich.');setStage('count');}catch(failure){setError(failure.message);}finally{setBusy(false);}};
  useEffect(()=>{if(['morning','handover'].includes(initialType)&&!initialDraft)choose(initialType);},[]);
  const calculateNow=()=>calculateCash('safe-count',calculationPayload);
  const afterCount=async()=>{try{const checked=await calculateNow();if(checked.looseMoneyCents===null)return setError('Bitte gib das lose Geld als gültigen Euro-Betrag ein. Punkt und Komma sind erlaubt.');setError('');setStage('review');}catch(failure){setError(failure.message);}};
  const confirmFirst=async()=>{if(pin.length!==4)return;setBusy(true);setError('');try{const employee=await verifyPin(pin);setFirstEmployee(employee);setPin('');setStage('second-pin');}catch(failure){setError(failure.message);}finally{setBusy(false);}};
  const saveCount = async (payload) => {
    let saved;
    try {
      saved = await onComplete(payload);
    } catch (failure) {
      if (failure.code !== 'SAFE_HANDOVER_SUBSTITUTE_CONFIRMATION_REQUIRED') throw failure;
      setPendingHandover({ payload, message:failure.message });
      setPin('');
      return;
    }
    setResult(saved);
    setPin('');
    setFirstEmployee(null);
    setPendingHandover(null);
    setStage('complete');
    await closeDraft?.('completed', draftSave.revisionRef.current);
  };

  const submit = async () => {
    if (pin.length !== 4) return;
    setBusy(true);
    setError('');
    try {
      await draftSave.flush();
      const checked = mode === 'confirmation' ? null : await calculateNow();
      const second = await verifyPin(pin, { excludeEmployeeId:firstEmployee.id });
      const pinPayload = type === 'handover'
        ? { handoverFromProofToken:firstEmployee.proofToken, handoverToProofToken:second.proofToken }
        : { counterProofToken:firstEmployee.proofToken, recorderProofToken:second.proofToken };
      await saveCount({
        countType:type, mode, previousEveningCountId:mode === 'confirmation' ? previous?.id : null,
        looseMoneyCents:checked?.looseMoneyCents || 0, coinRollCounts:rolls, banknoteCounts:notes, ...pinPayload,
      });
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  const confirmHandover = async () => {
    setBusy(true);
    setError('');
    try {
      await saveCount({ ...pendingHandover.payload, confirmHandoverSubstitute:true });
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };
  const resumeDraft=async()=>{setBusy(true);setError('');try{const payload=await loadContext(type);setContext(payload.context);setPin('');setFirstEmployee(null);setStage(['first-pin','second-pin'].includes(initialDraft.stage)?'review':initialDraft.stage);}catch(failure){setError(failure.message);}finally{setBusy(false);}};
  const discardDraft=async()=>{setBusy(true);setError('');try{await closeDraft?.('discarded',Number(initialDraft.revision));setType('');setMode('full_count');setLoose('');setRolls({});setNotes({});setEurocontrol('');setChecked({});setStage('type');}catch(failure){setError(failure.message);}finally{setBusy(false);}};
  const handoverTarget = context?.handoverTargetCents;
  const displayCount = result || (type==='handover' && handoverTarget != null ? {
    ...totals, eurocontrolTotalCents:handoverTarget,
    differenceCents:totals.countedTotalCents-handoverTarget,
  } : totals);
  return <div className="fixed inset-0 z-[110] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-5" role="dialog" aria-modal="true"><section className="flex max-h-[96dvh] w-full max-w-5xl flex-col overflow-hidden rounded-t-3xl bg-[#f7f4ef] text-black shadow-2xl sm:rounded-3xl"><header className="flex items-center justify-between bg-[#800000] px-4 py-4 text-white sm:px-6"><div><div className="text-xs font-bold uppercase tracking-[.2em] text-white/65">Tageskassenabrechnung</div><h2 className="text-xl font-black sm:text-2xl">Tresorzählung</h2></div><button onClick={closeSafely} className="flex min-h-11 min-w-11 items-center justify-center rounded-full hover:bg-white/10" aria-label="Schließen"><X/></button></header><div className="overflow-y-auto p-4 sm:p-6">{stage!=='resume'&&<WorkflowDraftStatus status={draftSave.status} lastSavedAt={draftSave.lastSavedAt}/>}<div className="mb-4 flex flex-wrap gap-2 text-xs font-bold"><span className="rounded-full bg-white px-3 py-1.5">Filiale: {branch}</span>{context?.businessDate&&<span className="rounded-full bg-white px-3 py-1.5">Geschäftstag: {context.businessDate}</span>}{type&&<span className="rounded-full bg-white px-3 py-1.5">{labels.title}</span>}</div>{error&&<div className="mb-4 rounded-xl border-2 border-red-300 bg-red-50 p-3 font-bold text-red-800">{error}</div>}
    {stage==='resume'&&<WorkflowDraftResume title="Tresorzählung" description={type?countTypeLabels(type).title:''} savedAt={initialDraft.savedAt} busy={busy} onDiscard={discardDraft} onContinue={resumeDraft}/>}
    {stage==='type'&&<div><Landmark className="mx-auto text-[#800000]" size={58}/><h3 className="mt-3 text-center text-2xl font-black">Welche Tresorzählung wird durchgeführt?</h3><div className="mt-6 grid gap-4 sm:grid-cols-2">{TYPES.map((item)=><button key={item.id} onClick={()=>choose(item.id)} className="min-h-36 rounded-2xl border-2 border-black/10 bg-white p-5 text-left hover:border-[#800000]"><strong className="text-xl">{item.title}</strong><span className="mt-2 block text-black/55">{item.text}</span></button>)}</div></div>}
    {stage==='morning'&&<div><ClipboardCheck className="mx-auto text-[#800000]" size={54}/><h3 className="mt-3 text-center text-2xl font-black">Abendstand des Vortags gemeinsam prüfen</h3><p className="mt-2 text-center text-black/60">Kontrolliert loses Geld, Rollen und Scheine. Setzt danach jeweils ein Häkchen.</p><PreviousRows count={previous} checked={checked} setChecked={setChecked}/><div className="mt-5 grid gap-3 sm:grid-cols-2"><button onClick={()=>{setMode('full_count');setStage('count');}} className="min-h-12 rounded-xl border-2 border-[#800000] bg-white px-4 font-black text-[#800000]">Abweichung festgestellt – neu zählen</button><button disabled={!allPreviousChecked} onClick={()=>setStage('review')} className="min-h-12 rounded-xl bg-[#800000] px-4 font-black text-white disabled:opacity-40">Alles stimmt überein</button></div></div>}
    {stage==='count'&&<div><h3 className="text-2xl font-black">Tresor vollständig zählen</h3><p className="mt-1 text-black/60">Die festen Kassenladen{settings.littleBerthaCents>0?' und Little Bertha sind':' sind'} verbindlicher Festbestand. Gezählt werden loses Geld, Rollen und Scheine.</p><div className="mt-4 grid gap-3 sm:grid-cols-3"><div className="rounded-xl bg-white p-4"><span className="text-xs font-black uppercase text-black/45">Kassenladen 1 + 2</span><strong className="block text-xl">{formatEuroFromCents(settings.fixedDrawerCents)}</strong></div>{settings.littleBerthaCents>0&&<div className="rounded-xl bg-white p-4"><span className="text-xs font-black uppercase text-black/45">Little Bertha</span><strong className="block text-xl">{formatEuroFromCents(settings.littleBerthaCents)}</strong></div>}<label className="rounded-xl bg-white p-4 text-xs font-black uppercase text-black/45">Loses Geld<input autoFocus inputMode="decimal" value={loose} onChange={(event)=>setLoose(event.target.value)} onKeyDown={(event)=>{if(event.key==='Enter'){event.preventDefault();refs.current[0]?.focus();}}} placeholder="0,00" className="mt-2 min-h-12 w-full rounded-lg border-2 px-3 text-right text-xl text-black outline-none focus:border-[#800000]"/></label></div><h4 className="mb-3 mt-6 text-lg font-black">Münzrollen in Stück</h4><CountRows items={COIN_ROLLS} counts={rolls} setCounts={setRolls} refs={refs} roll amounts={totals?.rollAmountCents}/><h4 className="mb-3 mt-6 text-lg font-black">Wechselgeldscheine in Stück</h4><CountRows items={SAFE_NOTES} counts={notes} setCounts={setNotes} refs={refs} offset={COIN_ROLLS.length} amounts={totals?.banknoteAmountCents}/><div className="mt-5 rounded-2xl bg-[#800000] p-5 text-white"><span className="text-xs font-black uppercase text-white/65">Aktuell gezählter Gesamtbestand</span><strong className="block text-3xl">{formatEuroFromCents(totals?.countedTotalCents)}</strong></div><button onClick={afterCount} className="mt-5 min-h-12 w-full rounded-xl bg-[#800000] px-5 font-black text-white">Zählung prüfen</button></div>}
    {stage==='review'&&<div><h3 className="text-center text-2xl font-black">Zählung gemeinsam prüfen</h3><p className="mt-2 text-center text-black/60">Nach der PIN-Bestätigung ist dieser Stand unveränderbar.</p><div className="mx-auto mt-5 max-w-2xl"><Summary count={mode==='confirmation'?previous:displayCount}/></div><button onClick={()=>{setPin('');setStage('first-pin');}} className="mx-auto mt-5 block min-h-12 rounded-xl bg-[#800000] px-7 font-black text-white">Mit zwei PINs verbindlich bestätigen</button></div>}
    {stage==='first-pin'&&<div className="mx-auto max-w-xl text-center"><ShieldCheck className="mx-auto text-[#800000]" size={58}/><h3 className="mt-3 text-2xl font-black">{labels.first} bestätigt</h3><p className="mt-2 text-black/60">Die anwesende Person gibt ihren persönlichen PIN selbst ein. Erst danach ermittelt die App den Klarnamen.</p><input autoFocus type="password" inputMode="numeric" autoComplete="off" maxLength={4} value={pin} onChange={(event)=>setPin(event.target.value.replace(/\D/g,'').slice(0,4))} className="mt-6 min-h-14 w-full rounded-xl border-2 bg-white px-4 text-center text-3xl text-black caret-[#800000] tracking-[.4em] outline-none focus:border-[#800000]" placeholder="••••"/><button disabled={busy||pin.length!==4} onClick={confirmFirst} className="mt-5 min-h-12 w-full rounded-xl bg-[#800000] font-black text-white disabled:opacity-40">{busy?'PIN wird geprüft …':'Erste Person bestätigen'}</button></div>}
    {stage==='second-pin'&&!pendingHandover&&<div className="mx-auto max-w-xl text-center"><ShieldCheck className="mx-auto text-[#800000]" size={58}/><h3 className="mt-3 text-2xl font-black">{labels.second} bestätigt</h3><p className="mt-2 text-black/60">Jetzt gibt die zweite, anwesende Person ihren eigenen PIN ein. Derselbe Mitarbeiter ist technisch ausgeschlossen.</p><input autoFocus type="password" inputMode="numeric" autoComplete="off" maxLength={4} value={pin} onChange={(event)=>setPin(event.target.value.replace(/\D/g,'').slice(0,4))} className="mt-6 min-h-14 w-full rounded-xl border-2 bg-white px-4 text-center text-3xl text-black caret-[#800000] tracking-[.4em] outline-none focus:border-[#800000]" placeholder="••••"/><button disabled={busy||pin.length!==4} onClick={submit} className="mt-5 min-h-12 w-full rounded-xl bg-[#800000] font-black text-white disabled:opacity-40">{busy?'PIN wird geprüft …':'Tresorzählung verbindlich abschließen'}</button></div>}
    {stage === 'second-pin' && pendingHandover && (
      <div className="mx-auto max-w-2xl rounded-xl border border-amber-400 bg-amber-50 p-5 text-amber-950">
        <h3 className="text-xl font-black">Ersatzübergabe</h3>
        <p role="alert" className="mt-2">{pendingHandover.message}</p>
        <div className="mt-4 flex flex-wrap gap-3">
          <button type="button" disabled={busy} onClick={()=>{
            setPendingHandover(null);
            setFirstEmployee(null);
            setError('');
            setStage('first-pin');
          }} className="min-h-12 rounded-xl border border-amber-500 px-4 font-bold">PINs neu eingeben</button>
          <button type="button" disabled={busy} onClick={confirmHandover} className="min-h-12 rounded-xl bg-[#800000] px-4 font-bold text-white">
            {busy ? 'Übergabe wird gespeichert …' : 'Ersatzübergabe bestätigen'}
          </button>
        </div>
      </div>
    )}
    {stage==='complete'&&result&&<div className="mx-auto max-w-2xl text-center"><div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-emerald-600 text-white"><Check size={46}/></div><h3 className="mt-4 text-3xl font-black">Tresorzählung abgeschlossen</h3><p className="mt-2 text-black/60">Der Datensatz ist gespeichert und kann nur noch gelesen werden.</p><div className="mt-5 text-left"><Summary count={result}/>{result.handoverSubstitute&&<p className="mt-4 rounded-xl bg-amber-100 p-4 text-sm font-bold text-amber-950">Ersatzübergabe protokolliert. Die übergebende Person hat bei der Morgenzählung nicht mitgezählt.</p>}<div className="mt-4 grid gap-3 sm:grid-cols-2">{result.participants?.map((person)=><div key={person.id} className="rounded-xl bg-white p-4"><span className="text-xs font-black uppercase text-black/40">{person.role}</span><strong className="mt-1 block text-lg">{person.name}</strong></div>)}</div></div><button onClick={onClose} className="mt-6 min-h-12 rounded-xl bg-emerald-700 px-8 font-black text-white">Fertig</button></div>}
  </div></section></div>;
}
