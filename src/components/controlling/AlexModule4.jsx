import { useEffect, useState } from 'react';

const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const moneyFormat = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const differenceFormat = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', signDisplay: 'exceptZero' });
const rateFormat = new Intl.NumberFormat('de-DE', { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' });
const checkLabels = {
  DEVIATION: 'Abweichung',
  MISSING_APP_VALUE: 'Filialabschluss fehlt',
  MISSING_QLIK: 'Qlik-Wert fehlt',
};
const control = 'rounded-lg border border-white/15 bg-[#373434] px-3 py-2 text-sm text-white disabled:opacity-50';
const tableStyle = 'w-full text-sm tabular-nums [&_td]:px-3 [&_td]:py-2 [&_th]:px-3 [&_th]:py-2 [&_td]:text-right [&_th]:text-right [&_td]:whitespace-nowrap';

function money(cents, signed = false) {
  return cents === null ? '—' : (signed ? differenceFormat : moneyFormat).format(cents / 100);
}

function rate(value) {
  return value === null ? '—' : rateFormat.format(value);
}

async function requestHore(path, options = {}) {
  const token = sessionStorage.getItem('token');
  const baseUrl = import.meta.env.VITE_API_URL;
  if (!token || !baseUrl) throw new Error('Die HoRe-API oder die Anmeldung ist nicht verfügbar.');
  const response = await fetch(`${baseUrl}/api/controlling/alex4/hore${path}`, {
    ...options,
    headers: { Authorization: `Bearer ${token}`, ...options.headers },
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || 'Die HoRe-Anfrage ist fehlgeschlagen.');
  return result;
}

function SummaryCard({ title, value, note, signed }) {
  return <div className="rounded-xl border border-white/10 bg-white/5 p-4">
    <div className="text-sm text-white/65">{title}</div>
    <strong className="mt-1 block text-xl tabular-nums">{money(value, signed)}</strong>
    <div className="mt-1 text-xs text-white/65">{note}</div>
  </div>;
}

function PlanForm({ year, month, record, onSaved }) {
  const [amount, setAmount] = useState(record.planCents === null ? '' : (record.planCents / 100).toFixed(2).replace('.', ','));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  async function save(event) {
    event.preventDefault();
    const raw = amount.trim();
    if (raw && !/^\d{1,9}(?:[,.]\d{1,2})?$/.test(raw)) {
      setError('Bitte einen Betrag ohne Tausendertrennzeichen eingeben, z. B. 125000,00.');
      return;
    }

    const [euros, cents = ''] = raw.split(/[,.]/);
    const planCents = raw === '' ? null : Number(euros) * 100 + Number(cents.padEnd(2, '0'));
    setPending(true);
    setError('');
    setSaved(false);
    try {
      await requestHore('/plan', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ year, month, filiale: record.filiale, planCents }),
      });
      setSaved(true);
      onSaved();
    } catch (writeError) {
      setError(writeError.message);
    } finally {
      setPending(false);
    }
  }

  return <form onSubmit={save} className="mt-4 flex flex-wrap items-end gap-3">
    <label className="grid gap-1 text-sm">
      Monatsplan in Euro
      <input className={control} inputMode="decimal" value={amount} disabled={pending}
        onChange={(event) => { setAmount(event.target.value); setSaved(false); setError(''); }}
        aria-describedby="hore-plan-help" />
    </label>
    <button className="rounded-lg bg-[#800000] px-4 py-2 text-sm font-bold disabled:opacity-50" disabled={pending}>
      {pending ? 'Speichert …' : 'Plan speichern'}
    </button>
    <span id="hore-plan-help" className="w-full text-xs text-white/65">Ein leeres Feld entfernt den Planwert.</span>
    {saved && <span role="status" className="text-sm text-emerald-300">Plan gespeichert.</span>}
    {error && <span role="alert" className="text-sm text-red-200">{error}</span>}
  </form>;
}

function Coverage({ period, record }) {
  if (record.filiale) return <>{record.reportedDays} / {record.expectedDays} Tage</>;
  return <>{record.coveredMarkets} / {period.markets.length} Märkte</>;
}

function Reconciliation({ period, record }) {
  if (!period.markets.some(({ expectedDays }) => expectedDays > 0)) return <span className="text-white/60">—</span>;
  if (record.verified) return <span className="text-emerald-300">Verifiziert</span>;
  const statuses = [];
  if (record.onlyQlik) statuses.push('Nur Qlik');
  else if (record.qlikOnlyMarkets > 0) statuses.push(`Nur Qlik (${record.qlikOnlyMarkets}/${period.markets.length} Märkte)`);
  if (record.differingDays > 0) statuses.push(`${record.differingDays} Abw.`);
  if (record.pendingDays > 0) statuses.push(record.onlyQlik ? `${record.pendingDays} Qlik-Tage offen` : `${record.pendingDays} offen`);
  return <span className={record.differingDays ? 'text-red-200' : 'text-amber-200'}>
    {statuses.length ? statuses.join(' · ') : 'Laufender Monat'}
  </span>;
}

function ReconciliationDetails({ exceptions, onlyQlik }) {
  if (!exceptions.length) return null;
  return <details className="mt-4">
    <summary className="font-medium">Offene und abweichende Geschäftstage ({exceptions.length})</summary>
    <div className="mt-2 overflow-x-auto">
      <table className={tableStyle}>
        <caption className="sr-only">Abgleich zwischen Filialabschluss und Qlik</caption>
        <thead><tr>
          <th scope="col" className="!text-left">Datum</th><th scope="col">Filialabschluss</th>
          <th scope="col">Qlik-Ist</th><th scope="col">Filiale − Qlik</th><th scope="col">Abgleich</th>
        </tr></thead>
        <tbody>{exceptions.map((check) => <tr key={check.date} className="border-t border-white/10">
          <th scope="row" className="!text-left">{check.date.split('-').reverse().join('.')}</th>
          <td>{money(check.branchCents)}</td><td>{money(check.qlikCents)}</td>
          <td>{money(check.differenceCents, true)}</td>
          <td>{check.qlikCents === null && check.branchCents === null && !onlyQlik ? 'Beide Umsatzwerte fehlen'
            : check.status === 'MISSING_APP_VALUE' && check.hasAppClosing ? 'Umsatz im Filialabschluss fehlt'
            : checkLabels[check.status]}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </details>;
}

function RevenueCells({ record }) {
  return <>
    <td>{money(record.planCents)}</td>
    <td>{money(record.actualCents)}</td>
    <td>{money(record.differenceCents, true)}</td>
    <td>{rate(record.differenceRate)}</td>
    <td>{rate(record.priorRate)}</td>
  </>;
}

function RevenueHeaders() {
  return <>
    <th scope="col">Plan</th><th scope="col">Qlik-Ist</th>
    <th scope="col">Abw. €</th><th scope="col">Abw. %</th><th scope="col">Zum Vorjahr</th>
  </>;
}

export default function AlexModule4({ year }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [market, setMarket] = useState('');
  const [month, setMonth] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    requestHore(`?year=${encodeURIComponent(year)}`, { signal: controller.signal }).then((result) => {
      if (!controller.signal.aborted) setData(result);
    }).catch((loadError) => {
      if (!controller.signal.aborted) setError(loadError.message);
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [year, revision]);

  const reload = () => setRevision((value) => value + 1);
  const current = data?.year === Number(year) ? data : null;
  const markets = current?.months[0].markets.map(({ filiale }) => filiale) ?? [];
  const summary = current && (market ? current.marketSummaries[market] : current.summary);
  const latest = current?.months.filter(({ total }) => total.reportedMarkets > 0).at(-1)?.month;
  const selectedMonth = month ?? latest ?? 1;
  const detail = current?.months[selectedMonth - 1];
  const marketDetail = market && detail?.markets.find(({ filiale }) => filiale === market);
  let runningCents = null;

  return <div className="mx-auto max-w-7xl text-white">
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <h2 className="text-xl font-bold">Umsatzplanung {year}</h2>
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-sm">Ansicht
          <select className={control} value={market} onChange={(event) => setMarket(event.target.value)} disabled={!current}>
            <option value="">Alle Märkte</option>
            {markets.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
        <button type="button" className={control} onClick={reload} disabled={loading}>Aktualisieren</button>
      </div>
    </div>
    {error && <p role="alert" className="mb-4 rounded-lg bg-red-950 p-3 text-red-100">{error}</p>}
    {loading && <p role="status" className="mb-4 text-sm text-white/65">HoRe-Daten werden geladen …</p>}
    {current && <>
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <SummaryCard title="Jahresplan" value={summary.yearPlanCents} note={`${summary.plannedMonths} / 12 Monate geplant`} />
        <SummaryCard title="Aufgelaufenes, verifiziertes Ist" value={summary.actualCents} note={`${summary.reportedMonths} abgelaufene, verifizierte Monate`} />
        <SummaryCard title="Abweichung zum Plan" value={summary.differenceCents} note={`${summary.comparedMonths} vergleichbare Monate`} signed />
      </div>
      <div className="overflow-x-auto rounded-xl border border-white/10">
        <table className={tableStyle}>
          <caption className="sr-only">HoRe-Jahresübersicht</caption>
          <thead className="bg-white/10 text-white/75"><tr>
            <th scope="col" className="!text-left">Monat</th><RevenueHeaders />
            {market && <th scope="col">Ist aufgelaufen</th>}
            <th scope="col">Qlik-Abdeckung</th>
            <th scope="col">Abgleich</th>
          </tr></thead>
          <tbody>{current.months.map((period) => {
            const record = market ? period.markets.find(({ filiale }) => filiale === market) : period.total;
            if (market && period.ended && record.verified) runningCents = (runningCents ?? 0) + record.actualCents;
            return <tr key={period.month} className={period.month === selectedMonth ? 'border-t border-white/10 bg-white/10' : 'border-t border-white/10'}>
              <th scope="row" className="!text-left font-medium">
                <button type="button" className="rounded px-1 py-1 text-left underline-offset-4 hover:underline aria-pressed:underline"
                  aria-pressed={period.month === selectedMonth} onClick={() => setMonth(period.month)}>{MONTHS[period.month - 1]}</button>
              </th>
              <RevenueCells record={record} />
              {market && <td>{period.ended && record.verified ? money(runningCents) : '—'}</td>}
              <td><Coverage period={period} record={record} /></td>
              <td><Reconciliation period={period} record={record} /></td>
            </tr>;
          })}</tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-white/65">
        HoRe prüft alle Verkaufstage bis heute. Sonntage und geschlossene NRW-Feiertage zählen nicht mit.
        „Nur Qlik“ kennzeichnet abgelaufene Monate mit Qlik-Umsatz ohne Filialabschlüsse.
        {current.qlikPlanException
          ? ' Für 2026 genügt vollständiges Qlik-Ist für die Planabweichung eines abgelaufenen Monats. Der Vorjahresvergleich setzt einen verifizierten Monat voraus.'
          : ' Planabweichung und Vorjahresvergleich setzen einen abgelaufenen, verifizierten Monat voraus.'}
      </p>
      <section className="mt-5 rounded-xl border border-white/10 bg-white/5 p-4" aria-label="Monatsdetails">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold">{MONTHS[selectedMonth - 1]} {market && `· ${market}`}</h3>
          <label className="flex items-center gap-2 text-sm">Monat
            <select className={control} value={selectedMonth} onChange={(event) => setMonth(Number(event.target.value))}>
              {MONTHS.map((label, index) => <option key={label} value={index + 1}>{label}</option>)}
            </select>
          </label>
        </div>
        <div className="overflow-x-auto">
          <table className={tableStyle}>
            <caption className="sr-only">Beiträge der Märkte im ausgewählten Monat</caption>
            <thead className="text-white/75"><tr>
              <th scope="col" className="!text-left">Markt</th><RevenueHeaders /><th scope="col">Qlik-Tage</th><th scope="col">Abgleich</th>
            </tr></thead>
            <tbody>{(marketDetail ? [marketDetail] : detail.markets).map((record) =>
              <tr key={record.filiale} className="border-t border-white/10">
                <th scope="row" className="!text-left">
                  <button type="button" className="underline underline-offset-4" onClick={() => setMarket(record.filiale)}>{record.filiale}</button>
                </th>
                <RevenueCells record={record} /><td><Coverage period={detail} record={record} /></td>
                <td><Reconciliation period={detail} record={record} /></td>
              </tr>
            )}</tbody>
          </table>
        </div>
        {marketDetail && <>
          <ReconciliationDetails exceptions={marketDetail.exceptions} onlyQlik={marketDetail.onlyQlik} />
          <PlanForm key={`${year}-${selectedMonth}-${market}`} year={year} month={selectedMonth} record={marketDetail}
            onSaved={reload} />
        </>}
      </section>
    </>}
  </div>;
}
