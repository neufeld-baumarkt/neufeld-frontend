import { useEffect, useRef, useState } from 'react';
import { CASH_DENOMINATIONS, countCashCents, formatEuroFromCents } from '../../lib/kasseneinzaehlung.mjs';
import { COIN_ROLLS } from '../../lib/tresorzaehlung.mjs';
import QuantityGrid from './QuantityGrid';

const notes = CASH_DENOMINATIONS.filter(({ cents }) => cents >= 500);
const rolls = COIN_ROLLS.map(({ label, rollValueCents }) => ({ cents:rollValueCents, label:`${label} Rolle` }));
const amounts = (denominations, counts) => Object.fromEntries(denominations.map(({ cents }) => [cents, cents * (Number(counts[cents]) || 0)]));
const titles = { count:'Kassensturz', 'safe-bag':'SafeBag nachzählen', safe:'Tresor überprüfen' };

export default function KassensturzModal({ mode = 'count', onClose }) {
  const dialogRef = useRef(null);
  const [counts, setCounts] = useState({});
  const [rollCounts, setRollCounts] = useState({});
  const denominations = mode==='safe-bag' ? notes : CASH_DENOMINATIONS;
  const title = titles[mode];
  const totalCents = countCashCents(counts) + rolls.reduce((sum, { cents }) => sum + cents * Number(rollCounts[cents] ?? 0), 0);
  const valid = Number.isSafeInteger(totalCents) && [...Object.values(counts), ...Object.values(rollCounts)].every((value) => {
    const quantity = Number(value);
    return Number.isSafeInteger(quantity) && quantity >= 0;
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return <dialog
    ref={dialogRef}
    role="dialog"
    aria-labelledby="kassensturz-title"
    onCancel={(event) => { event.preventDefault(); onClose(); }}
    className="m-auto max-h-[96dvh] w-[calc(100%_-_1rem)] max-w-5xl overflow-hidden rounded-2xl bg-[#f7f4ef] text-black shadow-2xl backdrop:bg-black/75"
  >
    <div className="flex max-h-[96dvh] flex-col">
      <header className="bg-[#800000] px-5 py-4 text-white">
        <h2 id="kassensturz-title" className="text-xl font-black">{title}</h2>
      </header>
      <div className="overflow-y-auto p-4 sm:p-6">
        {mode==='safe'&&<h3 className="mb-2 font-black">Lose Münzen und Scheine</h3>}
        <QuantityGrid denominations={denominations} counts={counts} setCounts={setCounts} amounts={amounts(denominations,counts)} submitSelector={mode==='safe' ? '[data-control-rolls] input' : '[data-end-cash-count]'} />
        {mode==='safe'&&<section data-control-rolls className="mt-5">
          <h3 className="mb-2 font-black">Münzrollen</h3>
          <QuantityGrid denominations={rolls} counts={rollCounts} setCounts={setRollCounts} amounts={amounts(rolls,rollCounts)} submitSelector="[data-end-cash-count]" />
        </section>}
        {!valid&&<p role="alert" className="mt-3 font-bold text-red-800">Bitte nur ganze, nicht negative Stückzahlen eingeben.</p>}
      </div>
      <footer className="flex flex-col gap-3 border-t bg-white p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div>
          <div className="text-sm font-bold">Gezählte Gesamtsumme</div>
          <output className="block text-2xl font-black">{valid ? formatEuroFromCents(totalCents) : '–'}</output>
        </div>
        <button type="button" data-end-cash-count onClick={onClose} className="min-h-12 rounded-xl bg-[#800000] px-5 font-black text-white">
          {mode==='count' ? 'Kassensturz beenden' : 'Kontrollzählung beenden'}
        </button>
      </footer>
    </div>
  </dialog>;
}
