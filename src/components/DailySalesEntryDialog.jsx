import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { kassenabrechnungApi } from '../lib/kassenabrechnungApi';
import { salesDate, salesEuro } from '../lib/dashboardSales.mjs';
import { germanMoneyToCents } from '../lib/einzahlungsbeleg.mjs';

const inputClass = 'mt-1 min-h-11 w-full rounded-lg border border-white/25 bg-[#262323] px-3 text-base text-white [color-scheme:dark] disabled:opacity-65';
const fields = [
  { key: 'customerCount', label: 'Kundenanzahl', mode: 'numeric' },
  { key: 'averageReceiptCents', label: 'Ø-Bon in €', mode: 'decimal' },
];

function formValues(data) {
  const customers = data.fromClosing.customerCount ?? data.manual.customerCount;
  const receipt = data.fromClosing.averageReceiptCents ?? data.manual.averageReceiptCents;
  return {
    customerCount: customers == null ? '' : String(customers),
    averageReceiptCents: receipt == null ? '' : (receipt / 100).toFixed(2).replace('.', ','),
  };
}

function nextDay(businessDate) {
  const date = salesDate(businessDate);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

export default function DailySalesEntryDialog({ branches, businessDate, today, onSaved, onClose }) {
  const dialogRef = useRef(null);
  const [selection, setSelection] = useState({ branchId: branches[0].id, businessDate });
  const [result, setResult] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState('');
  const current = result?.selection === selection ? result : null;
  const ready = Boolean(current?.entry);
  const writable = ready && fields.some(({ key }) => current.entry.fromClosing[key] == null);

  useEffect(() => {
    if (!dialogRef.current.open) dialogRef.current.showModal();
  }, []);

  useEffect(() => {
    if (!selection.businessDate) return undefined;
    const request = new AbortController();
    kassenabrechnungApi.manualSales(selection, request.signal).then(entry => {
      if (!request.signal.aborted) setResult({ selection, entry, form: formValues(entry) });
    }).catch(error => {
      if (!request.signal.aborted) setResult({ selection, error: error.message });
    });
    return () => request.abort();
  }, [selection]);

  const choose = (key, value) => {
    setSaveError('');
    setSelection(previous => ({ ...previous, [key]: value }));
  };

  const submit = async event => {
    event.preventDefault();
    if (!writable || saving) return;
    const advance = event.nativeEvent.submitter?.value === 'next';
    const values = { revision: current.entry.revision };
    for (const { key } of fields) {
      if (current.entry.fromClosing[key] != null) continue;
      const input = current.form[key].trim();
      const pattern = key === 'customerCount' ? /^\d+$/ : /^\d+(?:[,.]\d{1,2})?$/;
      if (input && !pattern.test(input)) {
        setSaveError(key === 'customerCount' ? 'Bitte gib die Kundenanzahl als ganze Zahl ein.' : 'Bitte gib den Ø-Bon mit höchstens zwei Nachkommastellen ein.');
        return;
      }
      const value = input ? (key === 'customerCount' ? Number(input) : germanMoneyToCents(input)) : null;
      if (input && (!Number.isInteger(value) || value > 2147483647)) {
        setSaveError('Der eingegebene Tageswert ist zu groß.');
        return;
      }
      values[key] = value;
    }

    setSaving(true);
    setSaveError('');
    setSaved(false);
    try {
      const entry = await kassenabrechnungApi.saveManualSales(selection, values);
      setResult({ selection, entry, form: formValues(entry) });
      setSaved(true);
      onSaved();
      if (advance && selection.businessDate < today) choose('businessDate', nextDay(selection.businessDate));
    } catch (error) {
      setSaveError(error.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onCancel={event => { if (saving) event.preventDefault(); }}
      aria-labelledby="daily-entry-title"
      className="fixed inset-0 m-auto h-fit max-h-[calc(100dvh_-_1.5rem)] w-[calc(100%_-_1rem)] max-w-md overflow-y-auto overscroll-contain rounded-2xl border border-white/20 bg-[#343030] p-0 text-white shadow-2xl backdrop:bg-black/65"
    >
      <header className="flex items-center justify-between gap-2 bg-[#800000] py-1 pl-4 pr-2">
        <h2 id="daily-entry-title" className="text-lg font-black">Tageswerte erfassen</h2>
        <button type="button" className="grid min-h-11 min-w-11 place-items-center rounded-lg hover:bg-white/10"
          aria-label="Erfassung schließen" disabled={saving} onClick={() => dialogRef.current.close()}>
          <X size={20} aria-hidden="true" />
        </button>
      </header>
      <form className="space-y-4 p-4" onSubmit={submit}>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block min-w-0 text-sm font-bold">
            Filiale
            <select className={inputClass} value={selection.branchId} disabled={saving}
              onChange={event => choose('branchId', Number(event.target.value))}>
              {branches.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          <label className="block min-w-0 text-sm font-bold">
            Geschäftstag
            <input className={inputClass} type="date" required min="0001-01-01" max={today}
              value={selection.businessDate} disabled={saving} onChange={event => choose('businessDate', event.target.value)} />
          </label>
        </div>

        {selection.businessDate && !current && <p role="status" className="text-sm text-white/75">Tageswerte werden geladen …</p>}
        {current?.error && (
          <p role="alert" className="text-sm text-amber-100">{current.error}{' '}
            <button type="button" className="min-h-11 underline" onClick={() => choose('businessDate', selection.businessDate)}>Neu laden</button>
          </p>
        )}
        {ready && (
          <>
            <p className="flex flex-wrap justify-between gap-2 text-sm text-white/85">
              <span>Tagesumsatz</span>
              <strong>{current.entry.revenueCents == null ? 'Noch kein Umsatz vorhanden' : salesEuro.format(current.entry.revenueCents / 100)}</strong>
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              {fields.map(({ key, label, mode }) => {
                const locked = current.entry.fromClosing[key] != null;
                return (
                  <label key={key} className="block min-w-0 text-sm font-bold">
                    {label}
                    <input className={inputClass} inputMode={mode} value={current.form[key]} disabled={saving || locked}
                      onChange={event => {
                        setSaved(false);
                        setSaveError('');
                        setResult({ ...current, form: { ...current.form, [key]: event.target.value } });
                      }} />
                    {locked && <span className="mt-1 block text-xs font-normal text-white/75">Aus dem Tagesabschluss</span>}
                  </label>
                );
              })}
            </div>
          </>
        )}
        {saveError && (
          <p role="alert" className="text-sm text-amber-100">{saveError}{' '}
            <button type="button" className="min-h-11 underline" onClick={() => choose('businessDate', selection.businessDate)}>Neu laden</button>
          </p>
        )}
        {saved && <p role="status" className="text-sm text-green-200">Gespeichert.</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="submit" disabled={!writable || saving} className="min-h-11 rounded-lg bg-[#800000] px-4 font-bold disabled:opacity-40">
            {saving ? 'Speichert …' : 'Speichern'}
          </button>
          {selection.businessDate < today && (
            <button type="submit" value="next" disabled={!writable || saving}
              className="min-h-11 rounded-lg border border-white/25 px-3 text-sm font-bold hover:bg-white/10 disabled:opacity-40">
              Speichern und nächster Tag
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
