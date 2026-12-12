import { useEffect, useRef, useState } from 'react';
import BankReleaseControl from './BankReleaseControl';
import IndependentCashRecount from './IndependentCashRecount';

export default function CashControlModal({ branch, businessDate, bankDayId, afterDayClose, onDocumentWithoutCount, onBankReleased, onClose }) {
  const [mode, setMode] = useState(bankDayId ? 'bank' : null);
  const dialogRef = useRef(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  const title = mode==='bank' ? 'Kontrolle vor dem Bankgang'
    : mode==='recount' ? 'Tresor und SafeBags nachzählen' : 'Tresor / Bar an Bank überprüfen';
  return <dialog ref={dialogRef} role="dialog" aria-labelledby="cash-control-title"
    onCancel={(event) => { event.preventDefault(); onClose(); }}
    className="m-auto max-h-[96dvh] w-[calc(100%_-_1rem)] max-w-5xl overflow-hidden rounded-2xl bg-[#f7f4ef] text-black shadow-2xl backdrop:bg-black/75">
    <div className="flex max-h-[96dvh] flex-col">
      <header className="flex items-center justify-between gap-3 bg-[#800000] px-5 py-4 text-white">
        <h2 id="cash-control-title" className="text-xl font-black">{title}</h2>
        <button type="button" onClick={onClose} className="min-h-11 rounded-xl border border-white/50 px-3 font-bold">Beenden</button>
      </header>
      <div className="overflow-y-auto p-4 sm:p-6">
        {!mode&&<div className="grid gap-3 sm:grid-cols-2">
          <button type="button" onClick={() => setMode('bank')} className="min-h-16 rounded-xl bg-[#800000] px-4 font-black text-white">Kontrolle vor dem Bankgang</button>
          <button type="button" onClick={() => setMode('recount')} className="min-h-16 rounded-xl border border-[#800000] px-4 font-black text-[#800000]">Tresor und SafeBags nachzählen</button>
        </div>}
        {mode==='bank'&&<BankReleaseControl branch={branch} initialDayId={bankDayId} afterDayClose={afterDayClose} onDocumentWithoutCount={onDocumentWithoutCount} onReleased={onBankReleased} />}
        {mode==='recount'&&<IndependentCashRecount branch={branch} businessDate={businessDate} />}
      </div>
    </div>
  </dialog>;
}
