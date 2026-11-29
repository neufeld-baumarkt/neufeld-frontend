import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { kassenabrechnungApi } from '../../lib/kassenabrechnungApi';
import TresorabschlussV2Process from './TresorabschlussV2Process';
import EinzahlungsbelegModal from './EinzahlungsbelegModal';
import CoinPickupReport from './CoinPickupReport';

export default function CoinPickupModal({ branch, businessDate, onClose }) {
  const [context, setContext] = useState(null);
  const [count, setCount] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    kassenabrechnungApi.coinPickupContext(branch).then((result) => {
      if (active) setContext(result);
    }).catch((failure) => {
      if (active) setError(failure.message);
    });
    return () => { active = false; };
  }, [attempt, branch, businessDate]);

  function restart() {
    setCount(null);
    setError('');
    setContext(null);
    setAttempt((current) => current + 1);
  }

  if (count) {
    const payload = (receipt) => ({ branch, businessDate, count, countWindow: context.countWindow, receipt });
    return <EinzahlungsbelegModal
      branch={branch}
      onClose={onClose}
      onRestartCount={restart}
      previewPickup={(receipt)=>kassenabrechnungApi.previewCoinPickup(payload(receipt), branch)}
      onConfirm={(receipt)=>kassenabrechnungApi.saveCoinPickup(payload(receipt), branch)}
      renderPickup={(report)=><>
        <CoinPickupReport report={report}/>
        <button type="button" onClick={onClose} className="mt-4 min-h-12 w-full rounded-xl bg-[#800000] font-black text-white">Fertig</button>
      </>}
    />;
  }

  return <div className="fixed inset-0 z-[110] flex items-end justify-center bg-black/75 sm:items-center sm:p-5" role="dialog" aria-modal="true" aria-labelledby="coin-pickup-title">
    <section className="flex max-h-[96dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-[#f7f4ef] text-black">
      <header className="flex items-center justify-between gap-3 bg-[#800000] px-5 py-4 text-white">
        <h2 id="coin-pickup-title" className="text-xl font-black">Kleingeldabholung · {branch}</h2>
        <button type="button" onClick={onClose} className="flex min-h-11 min-w-11 items-center justify-center" aria-label="Schließen"><X/></button>
      </header>
      <div className="overflow-y-auto p-4 sm:p-6">
        {error&&<><p role="alert" className="font-bold text-red-800">{error}</p><button type="button" onClick={restart} className="mt-3 min-h-11 rounded-xl border px-4 font-bold">Erneut versuchen</button></>}
        {!error&&!context&&<p role="status">Tresorkontext wird geladen …</p>}
        {context&&<><p className="mb-3 font-bold">Zählt den Tresor gemeinsam zu zweit.</p><TresorabschlussV2Process
          mode="coin-pickup"
          safeTargetCents={0}
          calculateCash={(workflow, data) => kassenabrechnungApi.calculate(workflow, data, branch)}
          fixedDrawerCents={context.fixedDrawerCents}
          littleBerthaCents={context.littleBerthaCents}
          onSaveCount={setCount}
          onBack={onClose}
        /></>}
      </div>
    </section>
  </div>;
}
