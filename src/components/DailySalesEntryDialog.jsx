import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { kassenabrechnungApi } from '../lib/kassenabrechnungApi';
import { nextSalesEntryDate, salesEuro } from '../lib/dashboardSales.mjs';

const inputClass = 'min-h-11 w-full rounded-lg border border-white/25 bg-[#262323] px-3 text-base text-white [color-scheme:dark] disabled:opacity-65';
const displayMoney = cents => cents == null ? '–' : salesEuro.format(cents / 100);
const storedCustomers = entry => entry.fromClosing.customerCount ?? entry.manual.customerCount;

function entryState(date, entries) {
  return {
    date, entries,
    inputs: Object.fromEntries(entries.map(entry => [entry.branchId, String(storedCustomers(entry) ?? '')])),
  };
}

function previewReceipt(entry, input) {
  const count = /^\d+$/.test(input.trim()) ? Number(input) : null;
  if (count === storedCustomers(entry)) return entry.averageReceiptCents;
  const reported = entry.fromClosing.averageReceiptCents ?? entry.manual.averageReceiptCents;
  return reported ?? (entry.revenueCents != null && count > 0 && count <= 2147483647
    ? Math.round(entry.revenueCents / count) : null);
}

export default function DailySalesEntryDialog({ businessDate, today, onSaved, onClose }) {
  const dialogRef = useRef(null);
  const focusFirstCount = useRef(true);
  const [selectedDate, setSelectedDate] = useState(businessDate);
  const [result, setResult] = useState(null);
  const [reload, setReload] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState('');
  const current = result?.date === selectedDate ? result : null;
  const edited = (current?.entries ?? []).filter(entry =>
    entry.fromClosing.customerCount == null && current.inputs[entry.branchId].trim() !== String(storedCustomers(entry) ?? '')
  );
  const nextDate = selectedDate ? nextSalesEntryDate(selectedDate) : null;
  const canAdvance = nextDate !== null && nextDate <= today;

  useEffect(() => {
    if (!dialogRef.current.open) dialogRef.current.showModal();
  }, []);

  useEffect(() => {
    if (!selectedDate) return undefined;
    const request = new AbortController();
    kassenabrechnungApi.manualSalesDay(selectedDate, request.signal).then(({ entries }) => {
      if (!request.signal.aborted) setResult(entryState(selectedDate, entries));
    }).catch(error => {
      if (!request.signal.aborted) setResult({ date: selectedDate, error: error.message });
    });
    return () => request.abort();
  }, [selectedDate, reload]);

  useEffect(() => {
    if (current?.entries && !saving && focusFirstCount.current) {
      focusFirstCount.current = false;
      dialogRef.current.querySelector('input[inputmode="numeric"]:enabled')?.focus();
    }
  }, [current, saving]);

  const reloadDate = () => {
    setResult(null);
    setSaveError('');
    setReload(value => value + 1);
  };

  const submit = async event => {
    event.preventDefault();
    if (!edited.length || saving) return;
    const advance = event.nativeEvent.submitter?.value === 'next';
    const entries = [];
    for (const { branchId, branchName, revision } of edited) {
      const input = current.inputs[branchId].trim();
      const customerCount = Number(input);
      if (!/^\d+$/.test(input) || !Number.isInteger(customerCount) || customerCount > 2147483647) {
        setSaveError(`${branchName} braucht eine gültige Kundenzahl als ganze Zahl.`);
        return;
      }
      entries.push({ branchId, revision, customerCount });
    }

    setSaving(true);
    setSaveError('');
    setSaved(false);
    try {
      const updated = await kassenabrechnungApi.saveManualSalesDay(selectedDate, entries);
      setResult(entryState(selectedDate, updated.entries));
      setSaved(true);
      onSaved();
      if (advance && canAdvance) {
        focusFirstCount.current = true;
        setResult(null);
        setSelectedDate(nextDate);
      }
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
      <form className="space-y-3 p-4" onSubmit={submit}>
        <label className="block text-sm font-bold">
          Geschäftstag
          <input className={`mt-1 ${inputClass}`} type="date" required min="0001-01-01" max={today}
            value={selectedDate} disabled={saving} onChange={event => {
              setSaved(false);
              setSaveError('');
              setResult(null);
              setSelectedDate(event.target.value);
            }} />
        </label>

        {selectedDate && !current && <p role="status" className="text-sm text-white/75">Tageswerte werden geladen …</p>}
        {current?.error && (
          <p role="alert" className="text-sm text-amber-100">{current.error}{' '}
            <button type="button" className="min-h-11 underline" onClick={reloadDate}>Neu laden</button>
          </p>
        )}
        {current?.entries && (
          <fieldset className="m-0 min-w-0 border-0 p-0">
            <legend className="mb-1 text-sm font-bold">Kundenzahlen</legend>
            <div className="divide-y divide-white/15">
              {current.entries.map(entry => {
                const { branchId, branchName, revenueCents } = entry;
                const input = current.inputs[branchId];
                const locked = entry.fromClosing.customerCount != null;
                return (
                  <label key={branchId} className="grid grid-cols-[minmax(0,1fr)_5.5rem] items-center gap-2 py-2">
                    <span className="min-w-0">
                      <span className="block font-bold">{branchName}</span>
                      <span className="block text-xs text-white/80">
                        Umsatz {displayMoney(revenueCents)} · Ø-Bon {displayMoney(previewReceipt(entry, input))}
                      </span>
                      {locked && <span className="block text-xs text-white/75">Aus dem Tagesabschluss</span>}
                    </span>
                    <input className={`${inputClass} text-right tabular-nums`} inputMode="numeric" autoComplete="off"
                      aria-label={`Kundenzahl ${branchName}`} value={input} disabled={saving || locked}
                      onFocus={event => event.currentTarget.select()}
                      onChange={event => {
                        setSaved(false);
                        setSaveError('');
                        setResult({ ...current, inputs: { ...current.inputs, [branchId]: event.target.value } });
                      }} />
                  </label>
                );
              })}
            </div>
          </fieldset>
        )}
        {saveError && (
          <p role="alert" className="text-sm text-amber-100">{saveError}{' '}
            <button type="button" className="min-h-11 underline" onClick={reloadDate}>Neu laden</button>
          </p>
        )}
        {saved && <p role="status" className="text-sm text-green-200">Gespeichert.</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="submit" disabled={!edited.length || saving} className="min-h-11 rounded-lg bg-[#800000] px-4 font-bold disabled:opacity-40">
            {saving ? 'Speichert …' : 'Speichern'}
          </button>
          {canAdvance && (
            <button type="submit" value="next" disabled={!edited.length || saving}
              className="min-h-11 rounded-lg border border-white/25 px-3 text-sm font-bold hover:bg-white/10 disabled:opacity-40">
              Speichern und nächster Tag
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
