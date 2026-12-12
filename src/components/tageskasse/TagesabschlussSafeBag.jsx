import { Landmark } from 'lucide-react';
import { CASH_DENOMINATIONS, countCashCents, formatEuroFromCents } from '../../lib/kasseneinzaehlung.mjs';
import { safeBagCountMatches } from '../../lib/tagesabschlussV2.mjs';
import QuantityGrid from './QuantityGrid';

const notes = CASH_DENOMINATIONS.filter(({ cents }) => cents >= 500);

export default function TagesabschlussSafeBag({ bookedCents, counts, setCounts, timedAccess, onUnavailable, onConfirm }) {
  const counted = countCashCents(counts);
  const hasInput = Object.values(counts).some((value) => value !== '');
  return <section className="mx-auto max-w-3xl">
    <div className="text-center">
      <Landmark className="mx-auto text-[#800000]" size={54}/>
      <h3 className="mt-3 text-2xl font-black">SafeBag kontrollieren</h3>
      {timedAccess&&<p className="mt-3">Sobald das Zeitschloss freigibt, gebt den zweiten PIN am Einwurftresor ein und öffnet ihn.</p>}
      <p className="mt-3">Zählt die Scheine im SafeBag dieses Geschäftstags und gebt die Stückzahlen ein.</p>
    </div>
    <div className="mt-5"><QuantityGrid denominations={notes} counts={counts} setCounts={setCounts} submitSelector="[data-confirm-safe-bag]"/></div>
    <p className="mt-4 font-bold">Gebuchtes Bar an Bank {formatEuroFromCents(bookedCents)}</p>
    <p role="status">Gezählt {formatEuroFromCents(counted)}</p>
    {hasInput&&counted!==bookedCents&&<p className="mt-2 text-red-800">Die Summe stimmt noch nicht mit dem gebuchten Betrag überein.</p>}
    <button type="button" data-confirm-safe-bag disabled={!safeBagCountMatches(counts, bookedCents)} onClick={onConfirm} className="mt-5 min-h-12 w-full rounded-xl bg-[#800000] px-4 font-black text-white disabled:opacity-40">SafeBag-Kontrolle bestätigen</button>
    {onUnavailable&&!hasInput&&<button type="button" onClick={onUnavailable} className="mt-3 min-h-11 w-full px-4 font-bold text-black/60">Einwurftresor lässt sich doch nicht öffnen</button>}
  </section>;
}
