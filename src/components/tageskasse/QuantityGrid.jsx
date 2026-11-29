import { useRef } from 'react';
import { formatEuroFromCents } from '../../lib/kasseneinzaehlung.mjs';

export default function QuantityGrid({ denominations, counts, setCounts, submitSelector, amounts = {} }) {
  const refs = useRef([]);
  const moveNext = (event, index) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const next = refs.current[index + 1]
      || event.currentTarget.closest('dialog,[role="dialog"]')?.querySelector(submitSelector);
    next?.focus();
    next?.select?.();
  };
  return <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
    {denominations.map((item, index)=><label key={item.cents} className="rounded-xl border bg-[#faf9f7] p-3 text-center">
      <span className="text-sm font-black">{item.label}</span>
      <input ref={(node)=>{refs.current[index]=node;}} type="number" min="0" inputMode="numeric"
        enterKeyHint={index===denominations.length-1?'done':'next'} value={counts[item.cents]??''}
        onChange={(event)=>setCounts((current)=>({...current,[item.cents]:event.target.value}))}
        onKeyDown={(event)=>moveNext(event,index)} onFocus={(event)=>event.currentTarget.select()}
        className="mt-2 min-h-12 w-full rounded-lg border px-2 text-center text-lg font-bold outline-none focus:border-[#800000] focus:ring-2 focus:ring-[#800000]/15" />
      <span className="mt-1 block text-xs text-black/45">= {formatEuroFromCents(amounts?.[item.cents]||0)}</span>
    </label>)}
  </div>;
}
