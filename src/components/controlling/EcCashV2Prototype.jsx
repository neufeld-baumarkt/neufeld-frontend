import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QlikExportControl from './QlikExportControl';

const VIEWS = [
  { id: 'pruefen', step: '01', label: 'Qlik-Werte prüfen', shortLabel: 'Prüfen', description: 'Tageswerte ansehen und bewusst bestätigen' },
  { id: 'sammelueberweisungen', step: '02', label: 'Überweisungen zuordnen', shortLabel: 'Sammelüberweisungen', description: 'FirstData und TeleCash abgleichen' },
  { id: 'monatsuebersicht', step: '03', label: 'Monat überblicken', shortLabel: 'Monatsübersicht', description: 'EC und Kreditkarten kompakt vergleichen' },
];
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const PAYMENT_LABELS = { EC_CASH: 'EC-Kartenzahlungen', KREDITKARTE: 'Kreditkartenzahlungen' };
const PROVIDER_BY_PAYMENT_TYPE = { EC_CASH: 'TeleCash', KREDITKARTE: 'FirstData' };
const STATUS_LABELS = { OFFEN: 'Neu', IN_PRUEFUNG: 'In Prüfung', BESTAETIGT: 'Bestätigt', KORRIGIERT: 'Korrigiert', VERTAGT: 'Vertagt', AUSGLEICH_AUSSTEHEND: 'Fehlbetrag offen', EXTERN_BESTAETIGT: 'Über Transfer bestätigt', ABWEICHEND: 'Abweichung', vorgeschlagen: 'Vorschlag', bestaetigt: 'Bestätigt', abgelehnt: 'Abgelehnt', vertagt: 'Vertagt', offen: 'Offen' };

function api(path, options = {}, responseType = 'json') {
  const baseUrl = import.meta.env.VITE_API_URL;
  if (!baseUrl) return Promise.reject(new Error('VITE_API_URL fehlt.'));
  return fetch(`${baseUrl}/api/controlling${path}`, {
    ...options,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${sessionStorage.getItem('token') || ''}`, ...(options.headers || {}) },
  }).then(async (response) => {
    if (response.ok && responseType === 'blob') return response.blob();
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.message || 'Die Anfrage ist fehlgeschlagen.');
    return payload;
  });
}
const euro = (cents) => new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(Math.abs(Number(cents) || 0) / 100);
const atNoon = (value) => new Date(`${value}T12:00:00`);
const shortDate = (value) => value ? new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: 'short' }).format(atNoon(value)) : '–';
const weekday = (value) => value ? new Intl.DateTimeFormat('de-DE', { weekday: 'long' }).format(atNoon(value)) : '';
const withPositiveRevenueItems = (overview) => ({
  ...overview,
  items: (overview?.items || []).filter((item) => Number(item?.qlikTotalCents) > 0),
});

function StatusBadge({ status }) {
  const tone = ['ABWEICHEND', 'AUSGLEICH_AUSSTEHEND'].includes(status)
    ? 'border-amber-300 bg-amber-100 text-amber-950'
    : ['VERTAGT', 'vertagt'].includes(status)
      ? 'border-slate-300 bg-slate-100 text-slate-700'
      : ['BESTAETIGT', 'EXTERN_BESTAETIGT', 'bestaetigt'].includes(status)
        ? 'border-emerald-300 bg-emerald-100 text-emerald-900'
        : ['OFFEN', 'IN_PRUEFUNG', 'vorgeschlagen'].includes(status)
          ? 'border-sky-300 bg-sky-100 text-sky-900'
          : 'border-slate-200 bg-slate-50 text-slate-600';
  return <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-black ${tone}`}>{STATUS_LABELS[status] || status}</span>;
}

function SummaryCards({ summary }) {
  const cards = [
    { label: 'Neu eingegangen', value: summary?.newCount || 0, note: 'wartet auf Sichtung', tone: 'border-sky-200 bg-sky-50 text-sky-950', labelTone: 'text-sky-700', noteTone: 'text-sky-800' },
    { label: 'Mit Abweichung', value: summary?.deviationCount || 0, note: 'sichtbar, aber nicht blockierend', tone: 'border-amber-200 bg-amber-50 text-amber-950', labelTone: 'text-amber-700', noteTone: 'text-amber-800' },
    { label: 'Wiedervorlage', value: summary?.deferredCount || 0, note: 'bewusst vertagt', tone: 'border-slate-200 bg-white text-slate-900', labelTone: 'text-slate-500', noteTone: 'text-slate-500' },
  ];

  return <div className="bg-[#eef0f2] px-4 py-2 lg:px-8">
    <div className="grid gap-3 sm:grid-cols-3">
      {cards.map((card) => <div key={card.label} className={`rounded-xl border px-4 py-2.5 ${card.tone}`}>
        <div className="flex items-start justify-between gap-3">
          <div className={`pt-0.5 text-xs font-black uppercase tracking-wide ${card.labelTone}`}>{card.label}</div>
          <div className="text-2xl font-black leading-none tabular-nums">{card.value}</div>
        </div>
        <div className={`mt-1 text-right text-xs ${card.noteTone}`}>{card.note}</div>
      </div>)}
    </div>
  </div>;
}

function TransferReportDownload({ year, month }) {
  const [downloading, setDownloading] = useState('');
  const [error, setError] = useState('');

  async function download(format, mimeType) {
    setDownloading(format);
    setError('');
    try {
      const period = `${year}-${String(month).padStart(2, '0')}`;
      const query = new URLSearchParams({ jahr: year, monat: month });
      const blob = await api(`/v2/transfer-report/${format}?${query}`, { headers: { Accept: mimeType } }, 'blob');
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `Alex2-Kartenzahlungen-${period}.${format}`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setDownloading('');
    }
  }

  const formats = [
    { extension: 'pdf', label: 'PDF', mimeType: 'application/pdf' },
    { extension: 'xlsx', label: 'Excel', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
  ];
  return <div>
    <div role="group" aria-label="Monatsbericht herunterladen" className="flex flex-wrap items-center gap-2">
      {formats.map(({ extension, label, mimeType }) => (
        <button type="button" key={extension} disabled={Boolean(downloading)} onClick={() => download(extension, mimeType)}
          className="rounded-lg border border-white/30 bg-white/10 px-4 py-2 text-sm font-bold text-white hover:bg-white/20 disabled:opacity-60">
          {downloading === extension ? `${label} wird erstellt …` : `Monatsbericht als ${label}`}
        </button>
      ))}
    </div>
    <p className="mt-1 text-xs text-white/80">Export nach Umsatzmonat</p>
    {error ? <p role="alert" className="mt-2 text-sm font-semibold text-white">{error}</p> : null}
  </div>;
}

function Header({ activeView, setActiveView, year, setYear, month, setMonth, refresh, summary, onSwitchToClassic }) {
  return <>
    <div className="rounded-t-2xl bg-gradient-to-br from-[#570000] via-[#750000] to-[#971616] px-5 py-4 text-white lg:px-8">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div>
          <div className="text-[10px] font-black uppercase tracking-[0.22em] text-white/60">Alex Modul 2 · geführte Ansicht</div>
          <h2 className="mt-1 text-2xl font-black sm:text-3xl">EC-Cash &amp; Kreditkarten</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/15 bg-black/10 p-2">
          <button type="button" onClick={onSwitchToClassic} className="rounded-lg border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-black text-white shadow-sm transition hover:border-white/35 hover:bg-white/15 focus:outline-none focus:ring-2 focus:ring-white/40">Zur klassischen Ansicht wechseln</button>
          <select aria-label="Monat" value={month} onChange={(event) => setMonth(Number(event.target.value))} className="rounded-lg border border-white/20 bg-white/10 px-3 py-2.5 text-sm font-bold text-white">{MONTHS.map((name, index) => <option className="text-slate-900" value={index + 1} key={name}>{name}</option>)}</select>
          <input aria-label="Jahr" type="number" min="2020" max="2100" value={year} onChange={(event) => setYear(Number(event.target.value))} className="w-24 rounded-lg border border-white/20 bg-white/10 px-3 py-2.5 text-sm font-bold text-white" />
          <button type="button" onClick={refresh} className="rounded-lg bg-white px-4 py-2.5 text-sm font-black text-[#720000] shadow-sm transition hover:bg-white/90">Neu laden</button>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-start gap-3">
        <QlikExportControl />
        <TransferReportDownload year={year} month={month} />
      </div>
    </div>
    <div className="border-b border-slate-200 bg-white px-4 py-3 lg:px-8">
      <div className="grid gap-2 md:grid-cols-3">
        {VIEWS.map((view) => {
          const active = activeView === view.id;
          const count = view.id === 'pruefen' ? (summary?.newCount || 0) + (summary?.deviationCount || 0) : 0;
          return <button key={view.id} type="button" onClick={() => setActiveView(view.id)} className={`flex min-h-[76px] items-center gap-3 rounded-xl border px-4 py-3 text-left transition ${active ? 'border-[#800000] bg-[#800000] text-white shadow-md' : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-white'}`}>
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-black ${active ? 'bg-white text-[#800000]' : 'bg-slate-200 text-slate-600'}`}>{view.step}</span>
            <span className="min-w-0 flex-1"><span className="block text-sm font-black">{view.label}</span><span className={`mt-0.5 block text-xs ${active ? 'text-white/70' : 'text-slate-500'}`}>{view.description}</span></span>
            {count ? <span className={`rounded-full px-2.5 py-1 text-xs font-black ${active ? 'bg-white text-[#800000]' : 'bg-amber-100 text-amber-900'}`}>{count}</span> : null}
          </button>;
        })}
      </div>
    </div>
    {activeView === 'pruefen' ? <SummaryCards summary={summary} /> : null}
  </>;
}

function BranchReviewCard({ branch, confirmComponent, busy }) {
  const progress = branch.componentProgress || { confirmed: 0, required: 0, complete: false };
  const hasComponents = Array.isArray(branch.components) && branch.components.length > 0;
  const [showDetails, setShowDetails] = useState(!progress.complete);

  useEffect(() => {
    if (progress.complete) setShowDetails(false);
  }, [progress.complete]);

  if (!hasComponents) {
    return <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><div className="flex items-center justify-between gap-2"><b>{branch.filiale}</b><StatusBadge status={branch.reviewStatus} /></div><div className="mt-4 text-xl font-black">{euro(branch.qlikAmountCents)}</div><div className="mt-1 text-xs text-slate-500">Vergleichswert: {branch.comparisonAmountCents == null ? 'nicht vorhanden' : euro(branch.comparisonAmountCents)}</div>{branch.reviewedBy ? <div className="mt-3 border-t pt-2 text-xs text-slate-400">Geprüft von {branch.reviewedBy}</div> : null}</div>;
  }

  return <div className={`overflow-hidden rounded-xl border bg-white shadow-sm ${progress.complete ? 'border-emerald-200' : 'border-slate-200'}`}>
    <div className="flex items-start justify-between gap-3 p-4">
      <div><div className="font-black text-slate-950">{branch.filiale}</div><div className="mt-1 text-xl font-black tabular-nums">{euro(branch.qlikAmountCents)}</div></div>
      <div className="text-right">
        <div className={`text-xs font-black ${progress.complete ? 'text-emerald-700' : 'text-slate-600'}`}>{progress.confirmed}/{progress.required} bestätigt</div>
        {progress.complete ? <button type="button" onClick={() => setShowDetails((value) => !value)} className="mt-2 text-xs font-bold text-slate-500 underline decoration-slate-300 underline-offset-2">{showDetails ? 'Details schließen' : 'Details anzeigen'}</button> : null}
      </div>
    </div>
    {showDetails ? <div className="divide-y border-t border-slate-100">
      {branch.components.map((component) => {
        const confirmed = component.reviewStatus === 'BESTAETIGT';
        const noRevenue = !component.requiresReview;
        return <button
          key={component.id}
          type="button"
          disabled={busy || confirmed || noRevenue}
          onClick={() => confirmComponent(component)}
          className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition ${confirmed ? 'bg-emerald-50/70' : noRevenue ? 'cursor-default bg-slate-50/70' : 'hover:bg-sky-50 disabled:opacity-60'}`}
          title={noRevenue ? 'Kein Umsatz – keine Bestätigung erforderlich' : confirmed ? 'Bereits bestätigt' : 'Einzelwert mit einem Klick bestätigen'}
        >
          <span><span className="block text-sm font-black text-slate-800">{component.label}</span>{component.reviewedBy ? <span className="mt-0.5 block text-[11px] text-slate-400">Geprüft von {component.reviewedBy}</span> : null}</span>
          <span className="flex items-center gap-2"><span className={`font-black tabular-nums ${noRevenue ? 'text-slate-400' : 'text-slate-950'}`}>{noRevenue ? 'kein Umsatz' : euro(component.amountCents)}</span><span aria-hidden="true" className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-black ${confirmed ? 'bg-emerald-600 text-white' : noRevenue ? 'bg-slate-200 text-slate-500' : 'border-2 border-sky-400 text-sky-700'}`}>{confirmed ? '✓' : noRevenue ? '–' : '1×'}</span></span>
        </button>;
      })}
    </div> : <div className="border-t border-emerald-100 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-800">Filiale vollständig geprüft ✓</div>}
  </div>;
}

function ReviewView({ items, decide, confirmComponent, confirmAllComponents, busy }) {
  const [expandedDate, setExpandedDate] = useState('');
  const listRef = useRef(null);

  useEffect(() => {
    if (!expandedDate || !window.matchMedia('(min-width: 1024px)').matches) return undefined;
    let secondFrame = 0;
    const firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => {
        const dayRows = listRef.current?.querySelectorAll(`[data-review-date="${expandedDate}"]`);
        const firstRow = dayRows?.[0];
        const lastRow = dayRows?.[dayRows.length - 1];
        const scrollArea = firstRow?.closest('main');
        if (!firstRow || !lastRow || !scrollArea) return;

        const scrollRect = scrollArea.getBoundingClientRect();
        const firstRect = firstRow.getBoundingClientRect();
        const lastRect = lastRow.getBoundingClientRect();
        const groupTop = firstRect.top - scrollRect.top + scrollArea.scrollTop;
        const groupHeight = lastRect.bottom - firstRect.top;
        const centeredTop = groupTop - Math.max((scrollArea.clientHeight - groupHeight) / 2, 16);
        scrollArea.scrollTo({ top: Math.max(0, centeredTop), behavior: 'smooth' });
      });
    });
    return () => {
      window.cancelAnimationFrame(firstFrame);
      if (secondFrame) window.cancelAnimationFrame(secondFrame);
    };
  }, [expandedDate]);

  const defer = (item) => { const note = window.prompt('Warum wird die Prüfung vertagt?'); if (!note) return; const deferredUntil = window.prompt('Wiedervorlage (JJJJ-MM-TT):'); if (deferredUntil) decide(item, { action: 'defer', note, deferredUntil }); };
  return <div className="space-y-5">
    <section ref={listRef} className="overflow-hidden rounded-xl border border-slate-200 bg-slate-100 shadow-sm">
      <div className="border-b border-slate-200 bg-slate-50 px-5 py-3"><h3 className="font-black text-slate-900">Tageswerte zur Prüfung</h3></div>
      {items.length === 0 ? <Empty text="Für diesen Monat liegen noch keine zugeordneten Qlik-Werte vor." /> : items.map((item, index) => {
        const key = `${item.datum}-${item.paymentType}`;
        const open = expandedDate === item.datum;
        const hasDeviation = item.comparisonStatus === 'ABWEICHEND';
        const startsNewDay = index > 0 && items[index - 1].datum !== item.datum;
        const usesComponentReview = item.branches.some((branch) => branch.components?.length);
        const allComponentsComplete = usesComponentReview && item.branches.every((branch) => branch.componentProgress?.complete || branch.componentProgress?.required === 0);
        return <div key={key} data-review-date={item.datum} className={`border-b border-slate-100 last:border-0 ${startsNewDay ? 'mt-2 border-t border-slate-200' : ''} ${hasDeviation ? 'bg-amber-50' : 'bg-white'}`}>
          <div className="grid gap-3 px-5 py-3 md:grid-cols-[115px_1fr] md:items-center xl:grid-cols-[115px_minmax(220px,1fr)_150px_150px_auto]">
            <div><div className="text-base font-black">{shortDate(item.datum)}</div><div className="text-xs text-slate-400">{weekday(item.datum)}</div></div>
            <div><div className="font-black">{PAYMENT_LABELS[item.paymentType]}</div><div className="mt-1 text-sm text-slate-500">Qlik-Summe aus {item.branches.length} Filialen</div></div>
            <div className="text-xl font-black tabular-nums md:text-right">{euro(item.qlikTotalCents)}</div>
            <div className="flex flex-wrap gap-1.5 md:justify-end xl:justify-start"><StatusBadge status={item.reviewStatus} />{hasDeviation ? <StatusBadge status="ABWEICHEND" /> : null}</div>
            <div className="flex flex-wrap gap-2 md:col-span-2 md:justify-end xl:col-span-1 xl:flex-nowrap">
              {usesComponentReview ? <span className={`rounded-lg px-4 py-2.5 text-xs font-black ${allComponentsComplete ? 'bg-emerald-100 text-emerald-800' : 'bg-sky-50 text-sky-800'}`}>{allComponentsComplete ? 'Vollständig geprüft ✓' : 'Einzelwerte bestätigen'}</span> : <button disabled={busy} type="button" onClick={() => decide(item, { action: 'confirm' })} className="rounded-lg bg-emerald-700 px-4 py-2.5 text-xs font-black text-white shadow-sm hover:bg-emerald-800 disabled:opacity-50">Geprüft &amp; bestätigen</button>}
              <button disabled={busy} type="button" onClick={() => defer(item)} className="rounded-lg border border-amber-400 bg-amber-50 px-3 py-2.5 text-xs font-black text-amber-950 hover:bg-amber-100 disabled:opacity-50">Später prüfen</button>
              <button type="button" onClick={() => setExpandedDate(open ? '' : item.datum)} className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-xs font-black text-slate-700 hover:bg-slate-50">{open ? 'Filialdetails schließen' : 'Filialen ansehen'}</button>
            </div>
          </div>
          {open ? <div className="border-t border-slate-200 bg-slate-50 p-4">
            {usesComponentReview && !allComponentsComplete ? <div className="mb-3 flex items-center justify-between gap-3 rounded-lg border border-sky-200 bg-sky-50 px-4 py-3">
              <div><div className="text-sm font-black text-sky-950">Alle Einzelwerte gemeinsam geprüft?</div><div className="text-xs text-sky-700">Bestätigt sämtliche Filial- und Providerwerte für {PAYMENT_LABELS[item.paymentType]} an diesem Tag.</div></div>
              <button disabled={busy} type="button" onClick={() => confirmAllComponents(item)} className="shrink-0 rounded-lg bg-sky-700 px-4 py-2.5 text-xs font-black text-white shadow-sm hover:bg-sky-800 disabled:opacity-50">Alle Einzelwerte bestätigen</button>
            </div> : null}
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">{item.branches.map((branch) => <BranchReviewCard key={branch.id} branch={branch} confirmComponent={confirmComponent} busy={busy} />)}</div>
          </div> : null}
        </div>;
      })}
    </section>
  </div>;
}

function TransferForm({ create, busy }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ paymentType: 'EC_CASH', buchungsdatum: new Date().toISOString().slice(0, 10), amount: '', referenz: '' });
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="rounded-lg bg-[#800000] px-4 py-2.5 text-sm font-black text-white">Überweisung erfassen</button>;
  const fieldClass = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-bold text-slate-900 outline-none focus:border-[#800000] focus:ring-2 focus:ring-[#800000]/15';
  return <form onSubmit={async (event) => { event.preventDefault(); await create(form); setOpen(false); }} className="w-full rounded-xl border border-slate-200 bg-slate-50 p-4">
    <div className="mb-4"><div className="font-black">Neue Sammelüberweisung</div><div className="mt-1 text-sm text-slate-500">Nur Bankbuchung erfassen – die Match-Engine erzeugt anschließend automatisch einen Vorschlag.</div></div>
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
      <div className="text-xs font-black text-slate-600">Dienstleister<div className={`${fieldClass} flex min-h-[42px] items-center`}>{PROVIDER_BY_PAYMENT_TYPE[form.paymentType]}</div></div>
      <label className="text-xs font-black text-slate-600">Zahlungsart<select value={form.paymentType} onChange={(e) => setForm({ ...form, paymentType: e.target.value })} className={fieldClass}><option value="EC_CASH">EC-Kartenzahlungen</option><option value="KREDITKARTE">Kreditkartenzahlungen</option></select></label>
      <label className="text-xs font-black text-slate-600">Buchungsdatum<input required type="date" value={form.buchungsdatum} onChange={(e) => setForm({ ...form, buchungsdatum: e.target.value })} className={fieldClass} /></label>
      <label className="text-xs font-black text-slate-600">Betrag<input required inputMode="decimal" placeholder="z. B. 1.234,56" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className={fieldClass} /></label>
      <label className="text-xs font-black text-slate-600">Bankreferenz<input placeholder="optional" value={form.referenz} onChange={(e) => setForm({ ...form, referenz: e.target.value })} className={fieldClass} /></label>
    </div>
    <div className="mt-4 flex gap-2 justify-end"><button type="button" onClick={() => setOpen(false)} className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold">Abbrechen</button><button disabled={busy} className="rounded-lg bg-[#800000] px-4 py-2.5 text-sm font-black text-white disabled:opacity-50">Überweisung speichern</button></div>
  </form>;
}

function CandidateEditor({ transfer, close, save }) {
  const [rows, setRows] = useState([]); const [error, setError] = useState('');
  useEffect(() => { api(`/v2/transfers/${transfer.id}/candidates`).then((data) => setRows(data.candidates)).catch((e) => setError(e.message)); }, [transfer.id]);
  const selected = rows.filter((row) => row.selected);
  return <div className="mt-4 rounded-lg border bg-slate-50 p-4"><div className="mb-3 flex justify-between"><b>Vorschlag manuell anpassen</b><button type="button" onClick={close}>✕</button></div>{error ? <ErrorBox text={error} /> : null}<div className="grid max-h-64 gap-2 overflow-y-auto md:grid-cols-2">{rows.map((row) => <label key={row.id} className="flex cursor-pointer items-center gap-3 rounded border bg-white p-3"><input type="checkbox" checked={row.selected} onChange={(e) => setRows((old) => old.map((item) => item.id === row.id ? { ...item, selected: e.target.checked } : item))} /><span className="flex-1"><b>{shortDate(row.datum)} · {row.filiale}</b></span><b>{euro(row.amountCents)}</b></label>)}</div><div className="mt-3 flex items-center justify-between"><b>Auswahl: {euro(selected.reduce((sum, row) => sum + row.amountCents, 0))}</b><button disabled={!selected.length} type="button" onClick={() => save(selected.map((row) => ({ paymentDayId: row.id })))} className="rounded bg-[#800000] px-3 py-2 font-black text-white disabled:opacity-50">Übernehmen</button></div></div>;
}

function TransferGroup({ provider, rows, busy, suggest, decide, match, correct, remove }) {
  const [editing, setEditing] = useState('');
  const decision = (row, action, extra = {}) => { let note = ''; let deferredUntil = null; if (action === 'confirm' && row.differenzCents !== 0 && !extra.settleCarryId) { note = window.prompt('Bitte begründe die Differenz:') || ''; if (!note) return; } if (action === 'defer') { note = window.prompt('Warum wird vertagt?') || ''; if (!note) return; deferredUntil = window.prompt('Wiedervorlage (JJJJ-MM-TT):'); if (!deferredUntil) return; } decide(row.id, { action, note, deferredUntil, ...extra }); };
  const correctAmount = (row) => {
    const amount = window.prompt('Neuer Betrag der Sammelüberweisung:', (row.betragCents / 100).toFixed(2).replace('.', ','));
    if (amount === null) return;
    const reason = window.prompt('Warum wird der Betrag korrigiert?', 'Tippfehler korrigiert');
    if (!String(reason || '').trim()) return;
    if (!window.confirm('Betrag wirklich korrigieren? Der bisherige Match wird nachvollziehbar zurückgesetzt und neu berechnet.')) return;
    correct(row.id, { amount, reason: reason.trim() });
  };
  const deleteTransfer = (row) => {
    const reason = window.prompt('Warum wird diese Sammelüberweisung gelöscht?', 'Fehleingabe');
    if (!String(reason || '').trim()) return;
    if (!window.confirm('Sammelüberweisung wirklich löschen? Bestätigte Matches werden dabei niemals gelöscht.')) return;
    remove(row.id, { reason: reason.trim(), source: 'V2_VIEW' });
  };
  return <section className="overflow-hidden rounded-xl border bg-white shadow-sm"><div className="border-b bg-slate-50 px-5 py-4"><h3 className="text-lg font-black">{provider}</h3><p className="text-sm text-slate-500">{rows.length} Überweisungen im gewählten Monat</p></div><div className="divide-y">{rows.length === 0 ? <Empty text={`Keine ${provider}-Überweisungen vorhanden.`} /> : rows.map((row) => { const editable = row.match_id && ['vorgeschlagen', 'vertagt'].includes(row.match_status); const carry = row.differenceCarry; const carrySuggestion = row.carrySuggestion; return <div key={row.id} className="p-5"><div className="grid gap-4 xl:grid-cols-[190px_1fr_160px_360px] xl:items-center"><div><div className="text-xs text-slate-400">{shortDate(row.buchungsdatum)} · {PAYMENT_LABELS[row.payment_type]}</div><div className="mt-1 font-black">{euro(row.betragCents)}</div><div className="text-xs text-slate-400">{row.referenz || 'ohne Referenz'}</div></div><div className="rounded-lg border bg-slate-50 px-4 py-3"><div className="text-[11px] font-black uppercase text-slate-400">Match-Engine</div><div className="mt-1 text-sm font-bold">{row.items?.length ? `${row.items.length} Filial-Tageswerte vorgeschlagen` : 'Noch kein Vorschlag'}</div>{carrySuggestion ? <div className="mt-2 rounded border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-900">Exakter Ausgleich gefunden: {euro(carrySuggestion.amountCents)} Fehlbetrag vom {shortDate(carrySuggestion.sourceDate)}.</div> : null}{carry?.status === 'OFFEN' ? <div className="mt-2 rounded border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900">Fehlbetrag vorgemerkt: {euro(carry.amountCents)}. Er bleibt offen, bis eine exakte positive Gegenbuchung bestätigt wird.</div> : null}{carry?.status === 'AUSGEGLICHEN' ? <div className="mt-2 rounded border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-900">Centgenau ausgeglichen mit der Überweisung vom {shortDate(carry.counterpartDate)}.</div> : null}</div><div><StatusBadge status={carry?.status === 'OFFEN' ? 'AUSGLEICH_AUSSTEHEND' : row.match_status || row.status} /><div className={`mt-2 font-black ${(row.differenzCents || 0) === 0 ? 'text-emerald-700' : 'text-amber-800'}`}>Differenz: {row.differenzCents == null ? '–' : euro(row.differenzCents)}</div>{carry?.status === 'AUSGEGLICHEN' && row.rawDifferenzCents ? <div className="text-xs text-slate-500">Ursprünglich {euro(row.rawDifferenzCents)}</div> : null}</div><div className="flex flex-wrap gap-2 xl:justify-end"><button disabled={busy} onClick={() => correctAmount(row)} className="rounded border border-[#800000] px-3 py-2 text-sm font-black text-[#800000]">Betrag korrigieren</button>{row.match_status !== 'bestaetigt' ? <button disabled={busy} onClick={() => deleteTransfer(row)} className="rounded border border-red-300 px-3 py-2 text-sm font-black text-red-700">Löschen</button> : null}{!row.match_id ? <button disabled={busy} onClick={() => suggest(row.id)} className="rounded bg-[#800000] px-3 py-2 text-sm font-black text-white">Match erneut berechnen</button> : editable ? <><button onClick={() => setEditing(editing === row.id ? '' : row.id)} className="rounded border px-3 py-2 text-sm font-black">Anpassen</button>{carrySuggestion ? <button disabled={busy} onClick={() => decision(row, 'confirm', { settleCarryId: carrySuggestion.id })} className="rounded bg-emerald-700 px-3 py-2 text-sm font-black text-white">Ausgleichen &amp; bestätigen</button> : <button disabled={busy} onClick={() => decision(row, 'confirm')} className="rounded bg-emerald-700 px-3 py-2 text-sm font-black text-white">Bestätigen</button>}<button disabled={busy} onClick={() => decision(row, 'defer')} className="rounded border border-amber-300 px-3 py-2 text-sm font-black">Vertagen</button><button disabled={busy} onClick={() => decision(row, 'reject')} className="rounded border px-3 py-2 text-sm font-black">Ablehnen</button></> : <span className="rounded-lg bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-800">Zuordnung abgeschlossen</span>}</div></div>{editing === row.id ? <CandidateEditor transfer={row} close={() => setEditing('')} save={(items) => match(row.id, items).then(() => setEditing(''))} /> : null}</div>; })}</div></section>;
}

function TransfersView({ transfers, busy, create, suggest, decide, match, correct, remove }) { return <div className="space-y-5"><div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between"><div><div className="text-lg font-black">Bankbuchung erfassen und Vorschlag prüfen</div><div className="mt-1 max-w-2xl text-sm leading-6 text-slate-500">Die Match-Engine sucht passende Qlik-Tageswerte und bereitet eine Zuordnung vor. Verbindlich wird sie erst, wenn Alex oder Mirko bestätigt.</div></div>{!transfers.length ? <TransferForm create={create} busy={busy} /> : null}</div>{transfers.length ? <div className="mt-4"><TransferForm create={create} busy={busy} /></div> : null}</div><div className="grid gap-3 sm:grid-cols-3"><div className="rounded-xl border bg-white p-4"><div className="text-xs font-black uppercase text-slate-400">Bankbuchungen</div><div className="mt-2 text-2xl font-black">{transfers.length}</div></div><div className="rounded-xl border bg-white p-4"><div className="text-xs font-black uppercase text-slate-400">Mit Vorschlag</div><div className="mt-2 text-2xl font-black">{transfers.filter((row) => row.match_id).length}</div></div><div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4"><div className="text-xs font-black uppercase text-emerald-700">Entschieden</div><div className="mt-2 text-2xl font-black text-emerald-950">{transfers.filter((row) => ['bestaetigt', 'abgelehnt'].includes(row.match_status || row.status)).length}</div></div></div>{['FirstData', 'TeleCash'].map((provider) => <TransferGroup key={provider} provider={provider} rows={transfers.filter((row) => String(row.provider).toLowerCase() === provider.toLowerCase())} busy={busy} suggest={suggest} decide={decide} match={match} correct={correct} remove={remove} />)}</div>; }

function MonthlyValue({ item }) {
  if (!item) return <span className="block text-center">–</span>;
  const statuses = item.confirmationStatuses?.length ? item.confirmationStatuses : [item.reviewStatus || 'OFFEN'];
  return <div className="flex flex-wrap items-center justify-start gap-2">
    <span className="font-bold tabular-nums">{euro(item.qlikTotalCents)}</span>
    <span className="flex flex-wrap justify-start gap-1">{statuses.map((status) => <StatusBadge key={status} status={status} />)}</span>
  </div>;
}

function MonthlyView({ items }) {
  const rows = useMemo(() => { const map = new Map(); items.forEach((item) => { const row = map.get(item.datum) || { datum: item.datum }; row[item.paymentType] = item; map.set(item.datum, row); }); return [...map.values()].sort((a, b) => b.datum.localeCompare(a.datum)); }, [items]);
  const ecTotal = rows.reduce((sum, row) => sum + (Number(row.EC_CASH?.qlikTotalCents) || 0), 0);
  const creditCardTotal = rows.reduce((sum, row) => sum + (Number(row.KREDITKARTE?.qlikTotalCents) || 0), 0);
  return <div className="space-y-5">
    <div className="grid gap-3 sm:grid-cols-3">
      <div className="rounded-xl border border-slate-200 bg-white p-4"><div className="text-xs font-black uppercase tracking-wide text-slate-400">Tage mit Werten</div><div className="mt-2 text-2xl font-black">{rows.length}</div></div>
      <div className="rounded-xl border border-sky-200 bg-sky-50 p-4"><div className="text-xs font-black uppercase tracking-wide text-sky-700">EC-Kartenzahlungen</div><div className="mt-2 text-2xl font-black text-sky-950">{euro(ecTotal)}</div></div>
      <div className="rounded-xl border border-violet-200 bg-violet-50 p-4"><div className="text-xs font-black uppercase tracking-wide text-violet-700">Kreditkartenzahlungen</div><div className="mt-2 text-2xl font-black text-violet-950">{euro(creditCardTotal)}</div></div>
    </div>
    <div className="overflow-hidden rounded-xl border bg-white shadow-sm"><div className="border-b bg-slate-50 px-5 py-4"><div className="font-black">Tagesübersicht des Monats</div><div className="mt-1 text-sm text-slate-500">Beträge werden bewusst ohne Vorzeichen dargestellt.</div></div><div className="overflow-x-auto"><table className="w-full min-w-[1000px] table-fixed text-sm"><colgroup><col className="w-[14%]" /><col className="w-[43%]" /><col className="w-[43%]" /></colgroup><thead><tr className="border-b bg-white text-left text-[11px] font-black uppercase text-slate-500"><th className="px-5 py-3">Datum</th><th className="px-4 py-3">EC-Karten · Qlik</th><th className="px-4 py-3">Kreditkarten · Qlik</th></tr></thead><tbody>{rows.length === 0 ? <tr><td colSpan="3"><Empty text="Keine Monatswerte vorhanden." /></td></tr> : rows.map((row) => <tr key={row.datum} className="border-b last:border-0 hover:bg-slate-50"><td className="px-5 py-4 font-black">{shortDate(row.datum)}</td><td className="px-4 py-4"><MonthlyValue item={row.EC_CASH} /></td><td className="px-4 py-4"><MonthlyValue item={row.KREDITKARTE} /></td></tr>)}</tbody></table></div></div>
  </div>;
}

function Empty({ text }) { return <div className="px-5 py-10 text-center text-sm font-bold text-slate-400">{text}</div>; }
function ErrorBox({ text }) { return <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-800">{text}</div>; }

export function EcCashV2Preview() { return <div className="h-[340px] overflow-hidden rounded-xl border border-white/10 bg-[#eef0f2] text-slate-900"><div className="bg-gradient-to-r from-[#650000] to-[#8d1010] px-5 py-4 text-white"><div className="text-[10px] font-black uppercase tracking-[0.18em] text-white/65">Alex Modul 2 · V2.0</div><div className="mt-1 text-xl font-black">EC-Cash / Kreditkarten</div></div><div className="flex gap-5 border-b bg-white px-5 py-3 text-xs font-black"><span className="text-[#800000]">Prüfen</span><span className="text-slate-400">Sammelüberweisungen</span><span className="text-slate-400">Monatsübersicht</span></div><div className="p-4"><div className="rounded-xl border bg-white p-5"><div className="font-black">Qlik-Werte aus der Datenbank</div><div className="mt-2 text-sm text-slate-500">Vier Filialen · bewusste Bestätigung · Tagesabschluss bleibt frei</div></div></div></div>; }

export default function EcCashV2Prototype({ onSwitchToClassic }) {
  const now = new Date(); const [activeView, setActiveView] = useState('pruefen'); const [year, setYear] = useState(now.getFullYear()); const [month, setMonth] = useState(now.getMonth() + 1); const [overview, setOverview] = useState({ items: [], summary: {} }); const [transfers, setTransfers] = useState([]); const [loading, setLoading] = useState(true); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const load = useCallback(async ({ showLoading = true } = {}) => { if (showLoading) setLoading(true); setError(''); try { const query = `?jahr=${year}&monat=${month}`; const [o, t] = await Promise.all([api(`/v2/overview${query}`), api(`/v2/transfers${query}`)]); setOverview(withPositiveRevenueItems(o)); setTransfers(t.transfers || []); } catch (e) { setError(e.message); } finally { if (showLoading) setLoading(false); } }, [year, month]);
  useEffect(() => { load(); }, [load]);
  const mutate = async (request) => { setBusy(true); setError(''); try { const result = await request(); await load({ showLoading: false }); if (result?.suggestionError) setError(`Sammelüberweisung gespeichert. Automatischer Match nicht möglich: ${result.suggestionError}`); return result; } catch (e) { setError(e.message); return null; } finally { setBusy(false); } };
  const review = (item, body) => mutate(() => api('/v2/reviews', { method: 'PATCH', body: JSON.stringify({ ...body, datum: item.datum, paymentType: item.paymentType }) })); const confirmComponent = (component) => mutate(() => api(`/v2/component-reviews/${component.id}`, { method: 'PATCH' })); const confirmAllComponents = (item) => mutate(() => api('/v2/component-reviews', { method: 'PATCH', body: JSON.stringify({ datum: item.datum, paymentType: item.paymentType }) })); const create = (body) => mutate(() => api('/v2/transfers', { method: 'POST', body: JSON.stringify(body) })); const correct = (id, body) => mutate(() => api(`/v2/transfers/${id}`, { method: 'PATCH', body: JSON.stringify(body) })); const remove = (id, body) => mutate(() => api(`/v2/transfers/${id}`, { method: 'DELETE', body: JSON.stringify(body) })); const suggest = (id) => mutate(() => api(`/v2/transfers/${id}/suggest`, { method: 'POST' })); const decide = (id, body) => mutate(() => api(`/v2/transfers/${id}/decision`, { method: 'POST', body: JSON.stringify(body) })); const match = (id, items) => mutate(() => api(`/v2/transfers/${id}/match`, { method: 'PUT', body: JSON.stringify({ items }) }));
  return <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#eef0f2] text-slate-900 shadow-[6px_6px_18px_rgba(0,0,0,0.7)]"><div className="shrink-0 overflow-hidden rounded-t-2xl border-b-[3px] border-[#800000] bg-[#eef0f2] shadow-[0_8px_16px_rgba(66,0,0,0.18)]"><Header activeView={activeView} setActiveView={setActiveView} year={year} setYear={setYear} month={month} setMonth={setMonth} refresh={load} summary={overview.summary} onSwitchToClassic={onSwitchToClassic} /></div><main className="min-h-0 flex-1 overflow-y-auto p-4 lg:p-7">{error ? <div className="mb-4"><ErrorBox text={error} /></div> : null}{overview.summary?.unresolvedPaymentTypeCount ? <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"><b>{overview.summary.unresolvedPaymentTypeCount} Qlik-Zahlarten sind noch ungeklärt.</b> Sie werden nicht automatisch zugeordnet.</div> : null}{loading ? <Empty text="Daten werden aus der Datenbank geladen …" /> : activeView === 'pruefen' ? <ReviewView items={overview.items || []} decide={review} confirmComponent={confirmComponent} confirmAllComponents={confirmAllComponents} busy={busy} /> : activeView === 'sammelueberweisungen' ? <TransfersView transfers={transfers} busy={busy} create={create} suggest={suggest} decide={decide} match={match} correct={correct} remove={remove} /> : <MonthlyView items={overview.items || []} />}</main></div>;
}
