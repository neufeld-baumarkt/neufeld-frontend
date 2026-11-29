import { useEffect, useRef, useState } from 'react';
import { CASH_DENOMINATIONS, countCashCents, formatEuroFromCents } from '../../lib/kasseneinzaehlung.mjs';
import QuantityGrid from './QuantityGrid';

export default function KassensturzModal({ onClose }) {
  const dialogRef = useRef(null);
  const [counts, setCounts] = useState({});
  const totalCents = countCashCents(counts);
  const amounts = Object.fromEntries(CASH_DENOMINATIONS.map(({ cents }) => [cents, cents * (Number(counts[cents]) || 0)]));
  const valid = Number.isSafeInteger(totalCents) && Object.values(counts).every((value) => {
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
    aria-labelledby="kassensturz-title"
    onCancel={(event) => { event.preventDefault(); onClose(); }}
    className="m-auto max-h-[96dvh] w-[calc(100%_-_1rem)] max-w-5xl overflow-hidden rounded-2xl bg-[#f7f4ef] text-black shadow-2xl backdrop:bg-black/75"
  >
    <div className="flex max-h-[96dvh] flex-col">
      <header className="bg-[#800000] px-5 py-4 text-white">
        <h2 id="kassensturz-title" className="text-xl font-black">Kassensturz</h2>
      </header>
      <div className="overflow-y-auto p-4 sm:p-6">
        <QuantityGrid denominations={CASH_DENOMINATIONS} counts={counts} setCounts={setCounts} amounts={amounts} submitSelector="[data-end-cash-count]" />
        {!valid&&<p role="alert" className="mt-3 font-bold text-red-800">Bitte nur ganze, nicht negative Stückzahlen eingeben.</p>}
      </div>
      <footer className="flex flex-col gap-3 border-t bg-white p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div>
          <div className="text-sm font-bold">Gezählte Gesamtsumme</div>
          <output className="block text-2xl font-black">{valid ? formatEuroFromCents(totalCents) : '–'}</output>
        </div>
        <button type="button" data-end-cash-count onClick={onClose} className="min-h-12 rounded-xl bg-[#800000] px-5 font-black text-white">
          Kassensturz beenden
        </button>
      </footer>
    </div>
  </dialog>;
}
