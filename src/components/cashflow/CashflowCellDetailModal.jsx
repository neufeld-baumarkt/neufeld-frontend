import { BRANCH_ORDER } from '../../lib/branchOrder.mjs';
import { useEffect, useState } from 'react';
import DatePicker from 'react-datepicker';
import 'react-datepicker/dist/react-datepicker.css';
import { CalendarDays, Trash2, X } from 'lucide-react';
import {
  getCashflowCorrectionCategories,
  getIsoDateParts,
  hasCashflowBookingChanges,
} from '../../lib/cashflowUi.mjs';

function formatEuro(value) {
  return new Intl.NumberFormat('de-DE', {
    style: 'currency',
    currency: 'EUR',
  }).format(Number(value || 0));
}

function toDateInputValue(value) {
  if (!value) return '';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return String(value).slice(0, 10);
  }

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

function getStatusLabel(status, isEinnahme) {
  if (isEinnahme) {
    return status === 'gebucht' ? 'Gebucht' : 'Geplant';
  }

  return status || 'angekuendigt';
}

const FILIALEN = ['Unternehmen', 'Verwaltung', ...BRANCH_ORDER];
const EINTRAG_TYPEN = ['betrag', 'feiertag'];
const TAGE = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const ZAHLUNGSARTEN = [
  { value: '', label: 'Nicht festgelegt' },
  { value: 'abbuchung', label: 'Abbuchung' },
  { value: 'ueberweisung', label: 'Überweisung' },
];

export default function CashflowCellDetailModal({
  isOpen,
  onClose,
  cell,
  buchungen = [],
  kategorien = [],
  onReload,
}) {
  const [editableBuchungen, setEditableBuchungen] = useState([]);
  const [initialEditableBuchungen, setInitialEditableBuchungen] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [error, setError] = useState('');
  const [categoryCorrectionOpen, setCategoryCorrectionOpen] = useState(false);

  useEffect(() => {
    const mapped = buchungen.map((buchung) => ({
      ...buchung,
      editKategorieId: Number(buchung.kategorie_id),
      editJahr: String(buchung.jahr ?? ''),
      editKw: String(buchung.kw ?? ''),
      editTag: buchung.tag || 'Mo',
      editBetrag: String(buchung.betrag ?? 0),
      editFiliale:
        Number(buchung.kategorie_id) === 1
          ? 'Unternehmen'
          : buchung.filiale || 'Verwaltung',
      editStatus: buchung.status || 'angekuendigt',
      editEintragTyp: buchung.eintrag_typ || 'betrag',
      editNotiz: buchung.notiz || '',
      editRechnungsnummer: buchung.rechnungsnummer || '',
      editRechnungsdatum: toDateInputValue(buchung.rechnungsdatum),
      editAvisNummer: buchung.avis_nummer || '',
      editZahlungsart: buchung.zahlungsart || '',
      editDatum: toDateInputValue(buchung.datum),
      editRechnungsbetragBrutto: String(buchung.rechnungsbetrag_brutto ?? buchung.betrag ?? 0),
      editSkontoProzent: String(buchung.skonto_prozent ?? 0),
    }));

    setEditableBuchungen(mapped);
    setInitialEditableBuchungen(mapped);
    setSelectedId(mapped[0]?.id || null);
    setError('');
    setSaving(false);
    setDeletingId(null);
    setCategoryCorrectionOpen(false);
  }, [buchungen, isOpen]);

  if (!isOpen || !cell) return null;

  const selectedBuchung =
    editableBuchungen.find((buchung) => buchung.id === selectedId) || null;
  const hasUnsavedChanges = hasCashflowBookingChanges(
    initialEditableBuchungen,
    editableBuchungen
  );

  const requestClose = () => {
    if (saving || deletingId) return;

    if (
      hasUnsavedChanges &&
      !window.confirm('Ungespeicherte Änderungen verwerfen und Fenster schließen?')
    ) {
      return;
    }

    onClose();
  };

  const isEinnahme = Number(selectedBuchung?.kategorie_id) === 1;
  const isCellEinnahme =
    Number(cell?.kategorieId ?? cell?.kategorie_id ?? selectedBuchung?.kategorie_id) === 1;

  const summe = editableBuchungen.reduce(
    (total, buchung) => total + Number(buchung.editBetrag || 0),
    0
  );

  const offeneBuchungen = editableBuchungen.filter(
    (buchung) => buchung.editStatus === 'angekuendigt'
  ).length;

  const updateLocalBuchung = (id, field, value) => {
    setEditableBuchungen((prev) =>
      prev.map((buchung) => {
        if (buchung.id !== id) return buchung;

        if (field === 'editEintragTyp' && value === 'feiertag') {
          return {
            ...buchung,
            editEintragTyp: value,
            editBetrag: '0',
          };
        }

        return { ...buchung, [field]: value };
      })
    );
  };

  const updateBookingDate = (id, date) => {
    if (!date) return;
    const parts = getIsoDateParts(date);
    setEditableBuchungen((prev) => prev.map((buchung) => buchung.id === id
      ? {
          ...buchung,
          editDatum: toDateInputValue(date),
          editJahr: String(parts.jahr),
          editKw: String(parts.kw),
          editTag: parts.tag,
        }
      : buchung));
  };

  const validateBuchung = (buchung) => {
    const jahr = Number(buchung.editJahr);
    const kw = Number(buchung.editKw);
    const betrag = Number(buchung.editBetrag);
    const isEinnahmenBuchung = Number(buchung.editKategorieId) === 1;

    if (!Number.isFinite(betrag)) {
      return 'Der Betrag ist ungültig.';
    }

    if (isEinnahmenBuchung) {
      if (betrag <= 0) {
        return 'Einnahmen müssen größer 0 sein.';
      }

      return '';
    }

    if (!Number.isInteger(jahr) || jahr < 2000 || jahr > 2100) {
      return 'Ungültiges Jahr.';
    }

    if (!Number.isInteger(kw) || kw < 1 || kw > 53) {
      return 'Ungültige KW.';
    }

    if (!TAGE.includes(buchung.editTag)) {
      return 'Ungültiger Tag.';
    }

    if (buchung.editEintragTyp === 'betrag' && betrag === 0) {
      return 'Ausgaben und Gutschriften müssen ungleich 0 sein.';
    }

    if (!FILIALEN.includes(buchung.editFiliale)) {
      return 'Ungültige Filiale.';
    }

    if (!EINTRAG_TYPEN.includes(buchung.editEintragTyp)) {
      return 'Ungültiger Eintragstyp.';
    }

    return '';
  };

  const saveSelectedAndClose = async () => {
    const baseUrl = import.meta.env.VITE_API_URL;
    const token = sessionStorage.getItem('token');

    if (!selectedBuchung) {
      setError('Keine Buchung ausgewählt.');
      return;
    }

    if (!baseUrl) {
      setError('VITE_API_URL fehlt.');
      return;
    }

    if (!token) {
      setError('Kein Login-Token vorhanden.');
      return;
    }

    const validationError = validateBuchung(selectedBuchung);

    if (validationError) {
      setError(validationError);
      return;
    }

    const isEinnahmenBuchung = Number(selectedBuchung.kategorie_id) === 1;

    const body = isEinnahmenBuchung
      ? {
          betrag: Number(selectedBuchung.editBetrag),
          status: selectedBuchung.editStatus,
          filiale: 'Unternehmen',
          eintrag_typ: 'betrag',
          notiz: null,
        }
      : {
          kategorie_id: Number(selectedBuchung.editKategorieId),
          jahr: Number(selectedBuchung.editJahr),
          kw: Number(selectedBuchung.editKw),
          tag: selectedBuchung.editTag,
          datum: selectedBuchung.editDatum || null,
          betrag: Number(selectedBuchung.editBetrag),
          filiale: selectedBuchung.editFiliale,
          status: selectedBuchung.editStatus,
          eintrag_typ: selectedBuchung.editEintragTyp,
          notiz: selectedBuchung.editNotiz,
          rechnungsnummer: selectedBuchung.editRechnungsnummer || null,
          rechnungsdatum: selectedBuchung.editRechnungsdatum || null,
          avis_nummer: selectedBuchung.editAvisNummer || null,
          zahlungsart: selectedBuchung.editZahlungsart || null,
          rechnungsbetrag_brutto: Number(selectedBuchung.editRechnungsbetragBrutto),
          skonto_prozent: Number(selectedBuchung.editSkontoProzent),
        };

    setSaving(true);
    setError('');

    try {
      const response = await fetch(
        `${baseUrl}/api/cashflow/buchungen/${selectedBuchung.id}`,
        {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(body),
        }
      );

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(
          data?.message || 'Buchung konnte nicht aktualisiert werden.'
        );
      }

      if (typeof onReload === 'function') {
        await onReload();
      }

      onClose();
    } catch (err) {
      setError(err.message || 'Fehler beim Speichern.');
    } finally {
      setSaving(false);
    }
  };

  const deleteBuchung = async (buchungId) => {
    const baseUrl = import.meta.env.VITE_API_URL;
    const token = sessionStorage.getItem('token');

    if (!baseUrl) {
      setError('VITE_API_URL fehlt.');
      return;
    }

    if (!token) {
      setError('Kein Login-Token vorhanden.');
      return;
    }

    const confirmed = window.confirm('Buchung wirklich löschen?');

    if (!confirmed) return;

    setDeletingId(buchungId);
    setError('');

    try {
      const response = await fetch(
        `${baseUrl}/api/cashflow/buchungen/${buchungId}`,
        {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(data?.message || 'Buchung konnte nicht gelöscht werden.');
      }

      if (typeof onReload === 'function') {
        await onReload();
      }

      onClose();
    } catch (err) {
      setError(err.message || 'Fehler beim Löschen.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[75] bg-black/60 px-4 flex items-center justify-center"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-[1100px] max-h-[86vh] rounded-2xl border border-white/10 bg-[#2f2d2d] shadow-[6px_6px_18px_rgba(0,0,0,0.75)] overflow-hidden">
        <div className="px-6 py-5 border-b border-white/10 flex items-start justify-between gap-6">
          <div>
            <div className="text-2xl font-bold text-white">
              {cell.tag} · {cell.kategorieName}
            </div>

            <div className="text-white/60 mt-1">
              KW {cell.kw} · {editableBuchungen.length} Buchung
              {editableBuchungen.length === 1 ? '' : 'en'} · Summe{' '}
              {formatEuro(summe)}
            </div>

            {offeneBuchungen > 0 && (
              <div className="text-orange-300 text-sm mt-2">
                {isCellEinnahme
                  ? `${offeneBuchungen} geplante Einnahme${offeneBuchungen === 1 ? '' : 'n'} offen`
                  : `${offeneBuchungen} angekündigte Buchung${offeneBuchungen === 1 ? '' : 'en'} offen`}
              </div>
            )}

            {error && <div className="text-red-300 text-sm mt-2">{error}</div>}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={requestClose}
              disabled={saving || !!deletingId}
              className="min-h-11 rounded-lg bg-white/10 px-4 py-2 text-white transition hover:bg-white/20 disabled:opacity-50"
            >
              Schließen
            </button>
            <button
              type="button"
              onClick={requestClose}
              disabled={saving || !!deletingId}
              aria-label="Fenster schließen"
              title="Schließen"
              className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20 disabled:opacity-50"
            >
              <X size={22} />
            </button>
          </div>
        </div>

        <div className="p-6 overflow-auto max-h-[calc(86vh-112px)]">
          {editableBuchungen.length === 0 ? (
            <div className="text-center text-white/50 py-10">
              Keine Buchungen in dieser Zelle.
            </div>
          ) : (
            <div className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {editableBuchungen.map((buchung, index) => {
                  const isSelected = buchung.id === selectedId;
                  const isOpen = buchung.editStatus === 'angekuendigt';
                  const isDeleting = deletingId === buchung.id;
                  const isBuchungEinnahme = Number(buchung.kategorie_id) === 1;
                  const title =
                    buchung.editEintragTyp === 'feiertag'
                      ? 'Feiertag'
                      : formatEuro(buchung.editBetrag);

                  return (
                    <div
                      key={buchung.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => setSelectedId(buchung.id)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          setSelectedId(buchung.id);
                        }
                      }}
                      className={`text-left rounded-xl border p-4 transition ${
                        saving || deletingId
                          ? 'opacity-50 pointer-events-none'
                          : 'cursor-pointer'
                      } ${
                        isSelected
                          ? 'border-white/40 bg-white/15'
                          : 'border-white/10 bg-black/25 hover:bg-white/10'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div
                            className={`text-lg font-bold ${
                              isOpen ? 'text-orange-300' : 'text-white'
                            }`}
                          >
                            {title}
                          </div>

                          <div className="text-white/65 text-sm mt-1">
                            {isBuchungEinnahme
                              ? 'Unternehmen'
                              : buchung.editFiliale}{' '}
                            · {getStatusLabel(buchung.editStatus, isBuchungEinnahme)}
                          </div>

                          {!isBuchungEinnahme && (
                            <div className="text-white/45 text-xs mt-2">
                              Jahr {buchung.editJahr} · KW {buchung.editKw} ·{' '}
                              {buchung.editTag}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <div className="text-white/35 text-xs">
                            #{index + 1}
                          </div>

                          <button
                            type="button"
                            title="Buchung löschen"
                            onClick={(event) => {
                              event.stopPropagation();
                              deleteBuchung(buchung.id);
                            }}
                            className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-300 hover:text-red-200 transition"
                          >
                            {isDeleting ? (
                              <span className="text-xs">...</span>
                            ) : (
                              <Trash2 size={16} />
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="rounded-xl border border-white/10 bg-black/25 p-5">
                {!selectedBuchung ? (
                  <div className="text-white/50 text-center py-8">
                    Keine Buchung ausgewählt.
                  </div>
                ) : (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <div className="text-white font-bold text-lg">
                          Ausgewählte Buchung bearbeiten
                        </div>
                        <div className="text-white/50 text-sm">
                          {isEinnahme
                            ? 'Geplante Einnahmen können beliebig angepasst werden. Mit dem Status Gebucht wird die Planung abgeschlossen.'
                            : 'Änderungen gelten nur für diese eine Buchung.'}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        {!isEinnahme && (
                          <button
                            type="button"
                            disabled={saving || !!deletingId}
                            onClick={() => setCategoryCorrectionOpen((open) => !open)}
                            className="min-h-12 rounded-xl bg-cyan-500/15 px-5 font-semibold text-cyan-100 transition hover:bg-cyan-500/25 disabled:opacity-50"
                          >
                            Kategorie korrigieren
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={saving || !!deletingId}
                          onClick={saveSelectedAndClose}
                          className="min-h-14 min-w-32 rounded-xl bg-emerald-600 px-8 py-3 text-lg font-bold text-white shadow-lg transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {saving ? 'Speichern...' : 'OK'}
                        </button>
                      </div>
                    </div>

                    {categoryCorrectionOpen && !isEinnahme && (
                      <div className="rounded-xl border border-cyan-300/20 bg-cyan-500/10 p-4">
                        <label className="mb-2 block text-sm font-bold text-cyan-100">
                          Neue Kategorie für diese Buchung
                        </label>
                        <select
                          value={selectedBuchung.editKategorieId}
                          disabled={saving || !!deletingId}
                          onChange={(event) => updateLocalBuchung(
                            selectedBuchung.id,
                            'editKategorieId',
                            Number(event.target.value)
                          )}
                          className="w-full rounded-lg border border-white/10 bg-[#252323] px-3 py-3 text-white outline-none disabled:opacity-50"
                        >
                          {getCashflowCorrectionCategories(kategorien, false).map((kategorie) => (
                            <option key={kategorie.id} value={kategorie.id}>
                              {kategorie.name}
                            </option>
                          ))}
                        </select>
                        <div className="mt-2 text-xs text-cyan-100/70">
                          Mit OK wird nur diese ausgewählte Buchung verschoben.
                        </div>
                      </div>
                    )}

                    {isEinnahme ? (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-bold text-white/50 mb-1">
                            {selectedBuchung.editStatus === 'gebucht'
                              ? 'Ist'
                              : 'Betrag'}
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={selectedBuchung.editBetrag}
                            disabled={saving || !!deletingId}
                            onChange={(event) =>
                              updateLocalBuchung(
                                selectedBuchung.id,
                                'editBetrag',
                                event.target.value
                              )
                            }
                            className={`w-full rounded-lg px-3 py-2 bg-black/35 border border-white/10 outline-none ${
                              selectedBuchung.editStatus === 'angekuendigt'
                                ? 'text-orange-300'
                                : 'text-white'
                            }`}
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-white/50 mb-1">
                            Status
                          </label>
                          <select
                            value={selectedBuchung.editStatus}
                            disabled={saving || !!deletingId}
                            onChange={(event) =>
                              updateLocalBuchung(
                                selectedBuchung.id,
                                'editStatus',
                                event.target.value
                              )
                            }
                            className={`w-full rounded-lg px-3 py-2 bg-black/35 border border-white/10 outline-none ${
                              selectedBuchung.editStatus === 'angekuendigt'
                                ? 'text-orange-300'
                                : 'text-white'
                            }`}
                          >
                            <option value="angekuendigt">Geplant</option>
                            <option value="gebucht">Gebucht</option>
                          </select>

                          {selectedBuchung.editStatus === 'gebucht' &&
                            selectedBuchung.abweichung_prozent != null && (
                              <div className="mt-4 rounded-lg border border-white/10 bg-black/25 p-3">
                                <div className="text-xs font-bold text-white/50">Abweichung</div>
                                <div className={`text-2xl font-bold mt-1 ${Number(selectedBuchung.abweichung_prozent)>=0?'text-green-400':'text-red-400'}`}>
                                  {Number(selectedBuchung.abweichung_prozent)>0?'+':''}{Number(selectedBuchung.abweichung_prozent).toFixed(2)} %
                                </div>
                              </div>
                            )}
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div>
                          <label className="block text-xs font-bold text-white/50 mb-1">
                            Jahr
                          </label>
                          <input
                            type="number"
                            min="2000"
                            max="2100"
                            value={selectedBuchung.editJahr}
                            disabled={saving || !!deletingId}
                            onChange={(event) =>
                              updateLocalBuchung(
                                selectedBuchung.id,
                                'editJahr',
                                event.target.value
                              )
                            }
                            className="w-full rounded-lg px-3 py-2 bg-black/35 border border-white/10 text-white outline-none disabled:opacity-50"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-white/50 mb-1">
                            KW
                          </label>
                          <input
                            type="number"
                            min="1"
                            max="53"
                            value={selectedBuchung.editKw}
                            disabled={saving || !!deletingId}
                            onChange={(event) =>
                              updateLocalBuchung(
                                selectedBuchung.id,
                                'editKw',
                                event.target.value
                              )
                            }
                            className="w-full rounded-lg px-3 py-2 bg-black/35 border border-white/10 text-white outline-none disabled:opacity-50"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-white/50 mb-1">
                            Tag
                          </label>
                          <select
                            value={selectedBuchung.editTag}
                            disabled={saving || !!deletingId}
                            onChange={(event) =>
                              updateLocalBuchung(
                                selectedBuchung.id,
                                'editTag',
                                event.target.value
                              )
                            }
                            className="w-full rounded-lg px-3 py-2 bg-black/35 border border-white/10 text-white outline-none disabled:opacity-50"
                          >
                            {TAGE.map((tag) => (
                              <option key={tag} value={tag}>
                                {tag}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-white/50 mb-1">
                            Kalender
                          </label>
                          <DatePicker
                            selected={selectedBuchung.editDatum ? new Date(`${selectedBuchung.editDatum}T12:00:00`) : null}
                            onChange={(date) => updateBookingDate(selectedBuchung.id, date)}
                            dateFormat="dd.MM.yyyy"
                            showWeekNumbers
                            calendarStartDay={1}
                            disabled={saving || !!deletingId}
                            customInput={(
                              <button
                                type="button"
                                className="w-full rounded-lg px-3 py-2 bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-300/20 text-cyan-100 flex items-center justify-center gap-2 disabled:opacity-50"
                              >
                                <CalendarDays size={18} />
                                {selectedBuchung.editDatum
                                  ? new Date(`${selectedBuchung.editDatum}T12:00:00`).toLocaleDateString('de-DE')
                                  : 'Monatskalender'}
                              </button>
                            )}
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-white/50 mb-1">
                            {selectedBuchung.editStatus === 'gebucht'
                              ? 'Ist'
                              : 'Betrag'}
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            value={selectedBuchung.editBetrag}
                            disabled={
                              saving ||
                              !!deletingId ||
                              selectedBuchung.editEintragTyp === 'feiertag'
                            }
                            onChange={(event) =>
                              updateLocalBuchung(
                                selectedBuchung.id,
                                'editBetrag',
                                event.target.value
                              )
                            }
                            className={`w-full rounded-lg px-3 py-2 bg-black/35 border border-white/10 outline-none disabled:opacity-50 ${
                              selectedBuchung.editStatus === 'angekuendigt'
                                ? 'text-orange-300'
                                : 'text-white'
                            }`}
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-white/50 mb-1">
                            Filiale
                          </label>
                          <select
                            value={selectedBuchung.editFiliale}
                            disabled={saving || !!deletingId}
                            onChange={(event) =>
                              updateLocalBuchung(
                                selectedBuchung.id,
                                'editFiliale',
                                event.target.value
                              )
                            }
                            className="w-full rounded-lg px-3 py-2 bg-black/35 border border-white/10 text-white outline-none disabled:opacity-50"
                          >
                            {FILIALEN.map((filiale) => (
                              <option key={filiale} value={filiale}>
                                {filiale}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-white/50 mb-1">
                            Status
                          </label>
                          <select
                            value={selectedBuchung.editStatus}
                            disabled={saving || !!deletingId}
                            onChange={(event) =>
                              updateLocalBuchung(
                                selectedBuchung.id,
                                'editStatus',
                                event.target.value
                              )
                            }
                            className={`w-full rounded-lg px-3 py-2 bg-black/35 border border-white/10 outline-none disabled:opacity-50 ${
                              selectedBuchung.editStatus === 'angekuendigt'
                                ? 'text-orange-300'
                                : 'text-white'
                            }`}
                          >
                            <option value="angekuendigt">angekuendigt</option>
                            <option value="gebucht">gebucht</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-white/50 mb-1">
                            Typ
                          </label>
                          <select
                            value={selectedBuchung.editEintragTyp}
                            disabled={saving || !!deletingId}
                            onChange={(event) =>
                              updateLocalBuchung(
                                selectedBuchung.id,
                                'editEintragTyp',
                                event.target.value
                              )
                            }
                            className="w-full rounded-lg px-3 py-2 bg-black/35 border border-white/10 text-white outline-none disabled:opacity-50"
                          >
                            {EINTRAG_TYPEN.map((typ) => (
                              <option key={typ} value={typ}>
                                {typ}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-white/50 mb-1">
                            Rechnungsnummer
                          </label>
                          <input
                            type="text"
                            value={selectedBuchung.editRechnungsnummer}
                            disabled={saving || !!deletingId}
                            onChange={(event) =>
                              updateLocalBuchung(
                                selectedBuchung.id,
                                'editRechnungsnummer',
                                event.target.value
                              )
                            }
                            placeholder="Rechnungsnummer"
                            className="w-full rounded-lg px-3 py-2 bg-black/35 border border-white/10 text-white placeholder-white/30 outline-none disabled:opacity-50"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-white/50 mb-1">
                            Rechnungsdatum
                          </label>
                          <input
                            type="date"
                            value={selectedBuchung.editRechnungsdatum}
                            disabled={saving || !!deletingId}
                            onChange={(event) =>
                              updateLocalBuchung(
                                selectedBuchung.id,
                                'editRechnungsdatum',
                                event.target.value
                              )
                            }
                            className="w-full rounded-lg px-3 py-2 bg-black/35 border border-white/10 text-white outline-none disabled:opacity-50"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-white/50 mb-1">
                            Original-Rechnungswert
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            value={selectedBuchung.editRechnungsbetragBrutto}
                            disabled={saving || !!deletingId}
                            onChange={(event) => updateLocalBuchung(
                              selectedBuchung.id,
                              'editRechnungsbetragBrutto',
                              event.target.value
                            )}
                            className="w-full rounded-lg px-3 py-2 bg-black/35 border border-white/10 text-white outline-none disabled:opacity-50"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-white/50 mb-1">
                            Skonto
                          </label>
                          <div className="grid grid-cols-3 gap-2">
                            {[0, 2, 3].map((rate) => (
                              <button
                                key={rate}
                                type="button"
                                disabled={saving || !!deletingId}
                                onClick={() => updateLocalBuchung(
                                  selectedBuchung.id,
                                  'editSkontoProzent',
                                  String(rate)
                                )}
                                className={`rounded-lg px-2 py-2 font-semibold ${Number(selectedBuchung.editSkontoProzent) === rate ? 'bg-emerald-500/30 text-emerald-100' : 'bg-white/10 text-white/65'}`}
                              >
                                {rate === 0 ? 'Nein' : `${rate} %`}
                              </button>
                            ))}
                          </div>
                          <div className="mt-2 text-xs text-white/50">
                            Geplant: {formatEuro(Number(selectedBuchung.editRechnungsbetragBrutto || 0) * (1 - Number(selectedBuchung.editSkontoProzent || 0) / 100))}
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-white/50 mb-1">
                            Avis-Nummer
                          </label>
                          <input
                            type="text"
                            value={selectedBuchung.editAvisNummer}
                            disabled={saving || !!deletingId}
                            onChange={(event) =>
                              updateLocalBuchung(
                                selectedBuchung.id,
                                'editAvisNummer',
                                event.target.value
                              )
                            }
                            placeholder="Avis-Nummer"
                            className="w-full rounded-lg px-3 py-2 bg-black/35 border border-white/10 text-white placeholder-white/30 outline-none disabled:opacity-50"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-white/50 mb-1">
                            Zahlungsart
                          </label>
                          <select
                            value={selectedBuchung.editZahlungsart}
                            disabled={saving || !!deletingId}
                            onChange={(event) =>
                              updateLocalBuchung(
                                selectedBuchung.id,
                                'editZahlungsart',
                                event.target.value
                              )
                            }
                            className="w-full rounded-lg px-3 py-2 bg-black/35 border border-white/10 text-white outline-none disabled:opacity-50"
                          >
                            {ZAHLUNGSARTEN.map((zahlungsart) => (
                              <option key={zahlungsart.value || 'leer'} value={zahlungsart.value}>
                                {zahlungsart.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="md:col-span-2">
                          <label className="block text-xs font-bold text-white/50 mb-1">
                            Notiz
                          </label>
                          <input
                            type="text"
                            value={selectedBuchung.editNotiz}
                            disabled={saving || !!deletingId}
                            onChange={(event) =>
                              updateLocalBuchung(
                                selectedBuchung.id,
                                'editNotiz',
                                event.target.value
                              )
                            }
                            placeholder="Notiz"
                            className="w-full rounded-lg px-3 py-2 bg-black/35 border border-white/10 text-white placeholder-white/30 outline-none disabled:opacity-50"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
