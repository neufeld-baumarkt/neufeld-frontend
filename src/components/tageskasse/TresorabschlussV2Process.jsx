import { parseMoneyToCents } from '../../lib/tagesabschlussV2.mjs';
import { useMemo, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, Landmark } from 'lucide-react';
import { formatEuroFromCents } from '../../lib/kasseneinzaehlung.mjs';
import { COIN_ROLLS, SAFE_NOTES, calculateSafeCount, coinRollWarning } from '../../lib/tresorzaehlung.mjs';
import { useCashCalculation } from '../../lib/useCashCalculation';

function CountInput({ label, value, result, onChange, onEnter, roll = false }) {
  const warning = roll && coinRollWarning(value);
  const colors = warning === 'critical' ? 'border-red-400 bg-red-100' : warning === 'low' ? 'border-yellow-400 bg-yellow-100' : 'border-black/10 bg-white';
  return <label className={`block w-full min-w-0 rounded-2xl border-2 p-3 text-center font-black ${colors}`}>
    <span>{label}</span>
    <input
      inputMode="numeric"
      value={value ?? ''}
      onChange={(event)=>onChange(event.target.value)}
      onKeyDown={(event)=>{if(event.key==='Enter'){event.preventDefault();onEnter?.();}}}
      className="mt-2 min-h-12 w-full min-w-0 rounded-xl border-2 border-black/10 px-3 text-center text-lg font-black outline-none focus:border-[#800000]"
    />
    <span className="mt-1 block text-sm font-normal text-black/50">{formatEuroFromCents(result)}</span>
  </label>;
}

const EMPTY_COUNTS = Object.freeze({});

export default function TresorabschlussV2Process({ mode, transferCents, safeTargetCents, fixedDrawerCents, littleBerthaCents, initialLooseMoney = '', initialRollCounts = EMPTY_COUNTS, initialNoteCounts = EMPTY_COUNTS, onConfirmMovement, onSaveCount, onBack, calculateCash, value, onChange }) {
  const [localInput, setLocalInput] = useState({ looseMoney: initialLooseMoney, rollCounts: initialRollCounts, noteCounts: initialNoteCounts });
  const input = value ?? localInput;
  const { looseMoney = '', rollCounts = EMPTY_COUNTS, noteCounts = EMPTY_COUNTS } = input;
  const updateInput = (patch) => (onChange ?? setLocalInput)({ ...input, ...patch });
  const [looseError, setLooseError] = useState('');
  const inputRefs = useRef([]);
  const calculationPayload=useMemo(()=>({countType:'closing',looseMoney,coinRollCounts:rollCounts,banknoteCounts:noteCounts,eurocontrolTotalCents:safeTargetCents}),[looseMoney,noteCounts,rollCounts,safeTargetCents]);
  const independent = mode === 'independent-recount';
  const {calculation:serverResult}=useCashCalculation({calculate:calculateCash,workflow:'safe-count',payload:calculationPayload,enabled:!independent,initialValue:{countedTotalCents:0,differenceCents:null,rollAmountCents:{},banknoteAmountCents:{}}});
  const localResult = independent ? {
    ...calculateSafeCount({fixedDrawerCents,littleBerthaCents,looseMoneyCents:parseMoneyToCents(looseMoney),coinRollCounts:rollCounts,banknoteCounts:noteCounts}),
    looseMoneyCents:parseMoneyToCents(looseMoney),
    rollAmountCents:Object.fromEntries(COIN_ROLLS.map(({cents,rollValueCents})=>[cents,(rollCounts[cents] || 0)*rollValueCents])),
    banknoteAmountCents:Object.fromEntries(SAFE_NOTES.map(({cents})=>[cents,(noteCounts[cents] || 0)*cents])),
  } : null;
  const result = localResult ?? serverResult;
  const isPickup = mode === 'coin-pickup';
  const showTarget = !isPickup && !independent;
  const differenceCents=result?.differenceCents;
  const updateCount = (group, key, value) => updateInput({
    [group]: { ...input[group], [key]: value === '' ? undefined : Number(String(value).replace(/\D/g, '') || 0) },
  });
  const saveCount = async () => {
    let checked;
    try { checked=independent ? localResult : await calculateCash('safe-count',calculationPayload); }
    catch(failure){setLooseError(failure.message);return;}
    if (!Number.isInteger(checked.looseMoneyCents)) {
      setLooseError('Bitte loses Geld eingeben.');
      return;
    }
    setLooseError('');
    onSaveCount?.({ ...checked, rollCounts, noteCounts });
  };

  if (mode === 'safe-movement') return <div className="mx-auto max-w-3xl text-center">
    {onBack&&<button type="button" onClick={onBack} className="mb-5 flex min-h-11 items-center gap-2 rounded-xl px-3 font-black text-black/60"><ArrowLeft size={19}/>Zur Übersicht</button>}
    <Landmark className="mx-auto text-[#800000]" size={58}/>
    <h3 className="mt-4 text-2xl font-black sm:text-3xl">Geld aus dem Tresor nehmen</h3>
    <div className="mt-6 rounded-2xl bg-[#800000] p-6 text-white">
      <p className="text-xl font-black sm:text-3xl">Nimm {formatEuroFromCents(transferCents)} aus dem Tresor und lege es zu Bar an Bank dazu.</p>
    </div>
    <button type="button" onClick={onConfirmMovement} className="mt-6 flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 text-lg font-black text-white"><CheckCircle2/>Erledigt</button>
  </div>;

  const nextRef = (index) => inputRefs.current[index + 1]?.focus();
  return <div className="mx-auto max-w-4xl">
    {onBack&&<button type="button" onClick={onBack} className="mb-5 flex min-h-11 items-center gap-2 rounded-xl px-3 font-black text-black/60"><ArrowLeft size={19}/>Zur Übersicht</button>}
    <div className="text-center"><Landmark className="mx-auto text-[#800000]" size={54}/><h3 className="mt-3 text-2xl font-black sm:text-3xl">Tresor zählen</h3></div>

    <div className="mt-5 grid gap-3 sm:grid-cols-2">
      <div className="rounded-2xl bg-white p-4"><span className="text-xs font-black uppercase text-black/45">2 Kassenladen</span><strong className="block text-2xl">{formatEuroFromCents(fixedDrawerCents)}</strong></div>
      {littleBerthaCents>0&&<div className="rounded-2xl bg-white p-4"><span className="text-xs font-black uppercase text-black/45">Little Bertha</span><strong className="block text-2xl">{formatEuroFromCents(littleBerthaCents)}</strong></div>}
    </div>

    <label className="mt-4 block text-sm font-black">Loses Geld
      <input ref={(element)=>{inputRefs.current[0]=element;}} value={looseMoney} onChange={(event)=>updateInput({ looseMoney: event.target.value })} onKeyDown={(event)=>{if(event.key==='Enter'){event.preventDefault();nextRef(0);}}} inputMode="decimal" placeholder="0,00" className={`mt-2 min-h-14 w-full rounded-xl border-2 bg-white px-4 text-xl font-black outline-none focus:border-[#800000] ${looseError ? 'border-red-500' : 'border-black/10'}`}/>
      {looseError&&<span className="mt-1 block text-sm text-red-700">{looseError}</span>}
    </label>

    <h4 className="mb-3 mt-6 text-xl font-black">Münzrollen</h4>
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {COIN_ROLLS.map((item,itemIndex)=>{const index=itemIndex+1;return <div className="min-w-0" key={item.cents} ref={(element)=>{const input=element?.querySelector('input');if(input)inputRefs.current[index]=input;}}><CountInput roll label={item.label} value={rollCounts[item.cents]} result={result?.rollAmountCents?.[item.cents]||0} onChange={(value)=>updateCount('rollCounts',item.cents,value)} onEnter={()=>nextRef(index)}/></div>;})}
    </div>

    <h4 className="mb-3 mt-6 text-xl font-black">Scheine</h4>
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {SAFE_NOTES.map((item,itemIndex)=>{const index=COIN_ROLLS.length+1+itemIndex;return <div className="min-w-0" key={item.cents} ref={(element)=>{const input=element?.querySelector('input');if(input)inputRefs.current[index]=input;}}><CountInput label={item.label} value={noteCounts[item.cents]} result={result?.banknoteAmountCents?.[item.cents]||0} onChange={(value)=>updateCount('noteCounts',item.cents,value)} onEnter={()=>nextRef(index)}/></div>;})}
    </div>

    <div className={`mt-6 rounded-2xl border-2 p-5 ${differenceCents === 0 ? 'border-emerald-400 bg-emerald-50 text-emerald-950' : 'border-red-400 bg-red-50 text-red-950'}`}>
      <div className="grid gap-4 sm:grid-cols-3">
        <div><span className="text-xs font-black uppercase opacity-50">Gezählt</span><strong className="block text-2xl">{formatEuroFromCents(result.countedTotalCents)}</strong></div>
        {showTarget && <div><span className="text-xs font-black uppercase opacity-50">EuroControl-SOLL</span><strong className="block text-2xl">{safeTargetCents == null ? 'Fehlt' : formatEuroFromCents(safeTargetCents)}</strong></div>}
        {showTarget && <div><span className="text-xs font-black uppercase opacity-50">Differenz</span><strong className="block text-2xl">{Number.isInteger(differenceCents) ? formatEuroFromCents(differenceCents,{signed:true}) : '—'}</strong></div>}
      </div>
    </div>
    <button type="button" onClick={saveCount} className="mt-6 min-h-14 w-full rounded-xl bg-[#800000] px-5 text-lg font-black text-white">{isPickup ? 'Weiter zum Einzahlungsbeleg' : independent ? 'Weiter zu den SafeBags' : 'Tresorzählung speichern'}</button>
  </div>;
}
