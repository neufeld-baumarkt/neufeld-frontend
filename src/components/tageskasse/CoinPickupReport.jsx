import { formatEuroCents } from '../../lib/einzahlungsbeleg.mjs';
import VerifiedReceiptStamp from './VerifiedReceiptStamp';

const timestamp = new Intl.DateTimeFormat('de-DE', {
  timeZone: 'Europe/Berlin', dateStyle: 'short', timeStyle: 'short',
});
const moneyOrDash = (cents) => cents == null ? '—' : formatEuroCents(cents);

export default function CoinPickupReport({ report }) {
  return <div className="rounded-xl bg-white p-4 text-[#21170f]">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h4 className="text-lg font-black">Kleingeldabholung</h4>
      {report.verified ? <VerifiedReceiptStamp/> : <strong className="rounded-lg bg-amber-100 px-3 py-2 text-amber-950">
        {report.expectedTotalCents == null ? 'Ausgangsbestand fehlt' : 'Abweichung offen'}
      </strong>}
    </div>
    <dl className="mt-4 grid gap-3 sm:grid-cols-2">
      <div><dt>Ausgangsbestand</dt><dd className="font-bold">{moneyOrDash(report.baseline?.counted_total_cents)}</dd></div>
      <div><dt>Ausgangsbestand vom</dt><dd className="font-bold">{report.baseline ? timestamp.format(new Date(report.baseline.measured_at)) : '—'}</dd></div>
      <div><dt>Erwarteter Gesamtbestand</dt><dd className="font-bold">{moneyOrDash(report.expectedTotalCents)}</dd></div>
      <div><dt>Gezählter Gesamtbestand</dt><dd className="font-bold">{formatEuroCents(report.countedTotalCents)}</dd></div>
      <div><dt>Differenz</dt><dd className="font-bold">{moneyOrDash(report.differenceCents)}</dd></div>
      <div><dt>Belegsumme</dt><dd className="font-bold">{formatEuroCents(report.receipt.totalCents)}</dd></div>
      <div><dt>Belegdatum und Uhrzeit</dt><dd className="font-bold">{report.receipt.depositDate.split('-').reverse().join('.')} · {report.receipt.depositTime}</dd></div>
      <div><dt>Terminal und Transaktion</dt><dd className="font-bold">{report.receipt.terminalNumber} · {report.receipt.transactionNumber}</dd></div>
      <div><dt>Bestätigt von</dt><dd className="font-bold">{report.receipt.reviewers.join(' · ')}</dd></div>
    </dl>
    {report.movements.length>0&&<details className="mt-4 rounded-lg border p-3">
      <summary className="cursor-pointer font-bold">Berücksichtigte Tresorbewegungen</summary>
      <ul className="mt-2 grid gap-1 text-sm">
        {report.movements.map((entry)=><li key={entry.id}>{timestamp.format(new Date(entry.booked_at))} · {entry.source==='drawer_closing'?'Kassenabrechnung':'Tagesabschluss'} · {formatEuroCents(entry.amount_cents)}</li>)}
      </ul>
    </details>}
  </div>;
}
