import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import { getToken, getUser } from '../../lib/auth';
import { compactSplitPayload, dateInBerlin, orderArticleMasterMatchesSearch, orderMeetsMinimumVe } from '../../lib/orderUi.mjs';
import { planBevermannDelivery, summarizeBevermannOrder } from '../../lib/bevermannOrder.mjs';
import BevermannLieferVorschau from './BevermannLieferVorschau';
import SplitModal_Mellerud from './SplitModal_Mellerud';

const euros = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const money = (cents) => euros.format(cents / 100);
const button = 'min-h-11 rounded-lg border border-black/20 px-4 py-2 text-sm font-semibold hover:bg-black/5';
const action = 'min-h-11 rounded-lg bg-black px-5 py-2 font-semibold text-white hover:bg-black/90 disabled:opacity-50';
const field = 'mt-2 flex min-h-11 w-full items-center rounded-lg border border-black/20 bg-white px-3 text-sm disabled:bg-black/5';
const articleColumns = ['EAN-Nr.', 'Neufeld-Art.-Nr.', 'Bevermann-Art.-Nr.', 'Artikelbezeichnung', 'VE / Stück',
  'Einzel-EK', 'Paletten-EK', 'Paletten', 'Zeilensumme', 'Split'];

export default function BestellModalBevermann({ lieferant, onClose, onSaved }) {
  const dialogRef = useRef(null);
  const previewRef = useRef(null);
  const searchRef = useRef(null);
  const savingRef = useRef(false);
  const [catalog, setCatalog] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [branch, setBranch] = useState('');
  const [search, setSearch] = useState('');
  const [activeResult, setActiveResult] = useState(0);
  const [highlightedArticle, setHighlightedArticle] = useState(null);
  const [quantities, setQuantities] = useState({});
  const [splits, setSplits] = useState({});
  const [deliveryMode, setDeliveryMode] = useState('');
  const [splitArticle, setSplitArticle] = useState(null);
  const [preview, setPreview] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [pendingOrder, setPendingOrder] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [today] = useState(() => dateInBerlin());
  const user = getUser();
  const draftKey = `bestellungen.bevermann.dev.${user?.id ?? user?.name ?? ''}`;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog.open) dialog.showModal();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    axios.get(`${import.meta.env.VITE_API_URL}/api/bestellungen/bevermann/artikelstamm`, {
      headers: { Authorization: `Bearer ${getToken()}` },
      signal: controller.signal,
    }).then(({ data }) => {
      if (controller.signal.aborted) return;
      setCatalog(data);
      setBranch(data.canSelectBranch ? '' : data.branches[0] ?? '');
      try {
        const draft = JSON.parse(sessionStorage.getItem(draftKey));
        if (draft && data.branches.includes(draft.branch)) {
          setBranch(draft.branch);
          setQuantities(draft.quantities ?? {});
          setSplits(Object.fromEntries(data.items.flatMap(({ id, orderable, ve_stueck, ek_cent }) => {
            const split = draft.splits?.[id];
            return orderable && split?.source_filiale === draft.branch
              && split.bestellte_kartons === Number(draft.quantities?.[id])
              && split.ve_groesse === ve_stueck && split.ek_einzel === ek_cent / 100
              && Array.isArray(split.zeilen)
              && split.zeilen.every((row) => data.splitBranches.includes(row.target_filiale))
              ? [[id, split]] : [];
          })));
          if (['both', 'internal'].includes(draft.deliveryMode)) setDeliveryMode(draft.deliveryMode);
          if (draft.pendingOrder?.submission_id && draft.pendingOrder.filiale === draft.branch) {
            setPendingOrder(draft.pendingOrder);
          }
        }
      } catch {
        // A missing or unreadable local draft must not prevent starting a new one.
      }
    }).catch(() => {
      if (!controller.signal.aborted) setLoadError(true);
    });
    return () => controller.abort();
  }, [draftKey, loadAttempt]);

  useEffect(() => {
    if (preview) previewRef.current?.focus();
    else if (branch) searchRef.current?.focus();
  }, [preview, branch]);

  const articles = catalog?.items ?? [];
  const branches = catalog?.branches ?? [];
  const splitBranches = catalog?.splitBranches ?? [];
  const minimum = catalog?.supplier.minimum_order_ve ?? lieferant.minimum_order_ve;
  const order = summarizeBevermannOrder(articles, quantities);
  const positions = new Map(order.positions.map((position) => [position.article.id, position]));
  const delivery = planBevermannDelivery({
    positions: order.positions, splits, source: branch, mode: deliveryMode,
    neighbor: catalog?.deliveryPartners?.[branch], profiles: catalog?.branchProfiles ?? {},
  });
  const canPreview = Boolean(branch) && orderMeetsMinimumVe(order.pallets, minimum)
    && !order.invalidQuantity && delivery.errors.length === 0;
  const results = search.trim() ? articles.filter((article) => orderArticleMasterMatchesSearch(article, search)) : [];
  const supplierNumberCounts = new Map();
  const budgetAmounts = new Map([[branch, order.totalCents]]);
  for (const { article } of order.positions) {
    for (const { target, units } of delivery.allocations.get(article.id) ?? []) {
      const cents = units * article.ek_cent;
      budgetAmounts.set(branch, budgetAmounts.get(branch) - cents);
      budgetAmounts.set(target, (budgetAmounts.get(target) ?? 0) + cents);
    }
  }
  for (const { supplier_article_no: number } of articles) {
    supplierNumberCounts.set(number, (supplierNumberCounts.get(number) || 0) + 1);
  }

  const selectArticle = (article) => {
    setSearch('');
    setHighlightedArticle(article.id);
    const row = document.getElementById(`bevermann-article-${article.id}`);
    row?.scrollIntoView({ block: 'center', inline: 'nearest' });
    const input = row?.querySelector('input');
    if (input) {
      input.focus();
      input.select();
    } else {
      row?.focus();
    }
  };

  const handleSearchKey = (event) => {
    if (event.key === 'Escape' && search) {
      event.preventDefault();
      setSearch('');
    } else if (event.key === 'Enter' && results.length) {
      event.preventDefault();
      selectArticle(results[activeResult] ?? results[0]);
    } else if (['ArrowDown', 'ArrowUp'].includes(event.key) && results.length) {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActiveResult((current) => (current + step + results.length) % results.length);
    }
  };

  const changeQuantity = (id, value) => {
    setQuantities((current) => ({ ...current, [id]: value }));
    setSplits(({ [id]: _previous, ...rest }) => rest);
    if (splits[id]) setDeliveryMode('');
  };

  const storeDraft = (pending = null) => {
    sessionStorage.setItem(draftKey, JSON.stringify({ branch, quantities, splits, deliveryMode, pendingOrder: pending }));
  };

  const saveDraft = () => {
    if (!canPreview) return;
    try {
      storeDraft();
      setSaveMessage('Entwurf in diesem Browser-Tab gespeichert.');
    } catch {
      setSaveMessage('Der Entwurf konnte in diesem Browser-Tab nicht gespeichert werden.');
    }
  };

  const submitOrder = async () => {
    if (savingRef.current || (!canPreview && !pendingOrder)) return;
    savingRef.current = true;
    setSubmitting(true);
    setSubmitError('');
    let response;
    try {
      const submission = pendingOrder ?? {
        submission_id: crypto.randomUUID(),
        supplier: 'bevermann',
        filiale: branch,
        bestelldatum: today,
        delivery_mode: delivery.hasSplit ? deliveryMode : 'single',
        positionen: order.positions.map(({ article, quantity }) => ({
          articleId: article.id, menge_kartons: quantity, revision: article.revision,
          ve_stueck: article.ve_stueck, ek_cent: article.ek_cent,
        })),
        split_details: compactSplitPayload(Object.fromEntries(
          order.positions.filter(({ article }) => splits[article.id]).map(({ article }) => [article.id, splits[article.id]])
        )),
      };
      storeDraft(submission);
      setPendingOrder(submission);
      response = await axios.post(`${import.meta.env.VITE_API_URL}/api/bestellungen`, { order: submission }, {
        headers: { Authorization: `Bearer ${getToken()}` },
        timeout: 15000,
      });
    } catch (error) {
      if ([400, 404, 409].includes(error.response?.status)) {
        setPendingOrder(null);
        try { storeDraft(); } catch {}
      }
      setSubmitError(error.response?.data?.message || 'Bestellung konnte nicht bestätigt werden. Bitte denselben Buchungsvorgang erneut versuchen.');
    } finally {
      savingRef.current = false;
      setSubmitting(false);
    }
    if (response) {
      try { sessionStorage.removeItem(draftKey); } catch {}
      toast.success('Bestellung gespeichert und Filialbudgets belastet.');
      onClose();
      void onSaved?.();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onCancel={(event) => { if (splitArticle || savingRef.current) event.preventDefault(); }}
      aria-labelledby="bevermann-order-title"
      className="fixed inset-0 m-auto max-h-[calc(100dvh_-_1rem)] w-[calc(100%_-_1rem)] max-w-[1700px] overflow-auto overscroll-contain rounded-2xl bg-white p-0 text-black shadow-2xl backdrop:bg-black/60 sm:w-[calc(100%_-_3rem)]"
    >
      <div inert={splitArticle ? '' : undefined}>
        <header className="border-b border-black/15 px-4 py-5 sm:px-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 id="bevermann-order-title" className="text-2xl font-extrabold tracking-tight sm:text-[32px]">BEVERMANN</h2>
              <p className="mt-1 text-sm text-black/70">Bestellvorschau · Mindestbestellung {minimum} Paletten</p>
            </div>
            <button type="button" className={button} disabled={submitting} onClick={() => dialogRef.current.close()}>Schließen</button>
          </div>
          <div className="mt-5 grid gap-4 border-t border-black pt-4 sm:grid-cols-3">
            <label className="text-sm font-semibold">
              Filiale
              <select className={field} value={branch} disabled={preview || !!pendingOrder || !catalog?.canSelectBranch || branches.length === 0}
                onChange={(event) => { setBranch(event.target.value); setSplits({}); setDeliveryMode(''); }}>
                <option value="">{catalog ? 'Bitte Filiale auswählen' : 'Filialen werden geladen …'}</option>
                {branches.map((name) => <option key={name}>{name}</option>)}
              </select>
            </label>
            <div className="text-sm font-semibold">Lieferant<div className={field}>{lieferant.name}</div></div>
            <div className="text-sm font-semibold">Bestelldatum<time className={field} dateTime={today}>{today}</time></div>
          </div>
        </header>

        {loadError && (
          <div className="flex flex-wrap items-center gap-3 px-4 py-5 sm:px-6">
            <p role="alert">Artikel und Filialen konnten nicht geladen werden.</p>
            <button className={button} type="button" onClick={() => { setLoadError(false); setLoadAttempt((value) => value + 1); }}>
              Erneut laden
            </button>
          </div>
        )}
        {!loadError && !catalog && <p className="px-6 py-5" role="status">Bevermann-Artikel werden geladen …</p>}

        {catalog && pendingOrder && (
          <div className="space-y-3 p-4 sm:px-6">
            <p role="status">{submitting ? 'Bestellung und Budgets werden gebucht …' : 'Für diese Bestellung steht noch eine Buchungsbestätigung aus.'}</p>
            {!submitting && <button type="button" className={action} onClick={submitOrder}>Buchung erneut prüfen</button>}
          </div>
        )}
        {submitError && <p className="px-4 pt-3 text-sm font-semibold text-red-700 sm:px-6" role="alert">{submitError}</p>}
        {catalog && !pendingOrder && <>
          {preview ? (
            <section className="border-b border-black/15 px-4 py-4 sm:px-6" aria-labelledby="bevermann-preview-title">
              <h3 id="bevermann-preview-title" ref={previewRef} tabIndex={-1} className="text-lg font-bold">Bestellvorschau</h3>
              <p className="text-sm text-black/65">Beim Buchen wird die Bestellung gespeichert und der Netto-EK auf die Filialbudgets verteilt.</p>
            </section>
          ) : (
            <div className="relative z-20 border-b border-black/15 px-4 py-4 sm:px-6">
              <div className="relative max-w-[760px]" onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) setSearch('');
              }}>
                <label className="block text-sm font-semibold">
                  Artikelsuche
                  <input ref={searchRef} type="search" value={search} disabled={!branch}
                    onChange={(event) => { setSearch(event.target.value); setActiveResult(0); }}
                    onKeyDown={handleSearchKey}
                    placeholder="Artikelbezeichnung, EAN, Neufeld- oder Bevermann-Art.-Nr."
                    className={field} />
                </label>
                {search.trim() && <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-64 overflow-auto rounded-lg border border-black/20 bg-white shadow-xl">
                  {results.length === 0 ? <p role="status" className="px-4 py-3 text-sm">Keine Treffer gefunden.</p> : (
                    results.map((article, index) => (
                      <button key={article.id} type="button" onClick={() => selectArticle(article)}
                        className={`block w-full border-b border-black/10 px-4 py-2 text-left text-sm ${index === activeResult ? 'bg-[#fff1cc]' : 'hover:bg-black/5'}`}>
                        <strong>{article.name}</strong>
                        <span className="block text-xs text-black/65">Bevermann {article.supplier_article_no} · Neufeld {article.kunden_art_nr ?? '—'} · EAN {article.ean ?? '—'}</span>
                      </button>
                    ))
                  )}
                </div>}
              </div>
            </div>
          )}

          {preview ? (
            <>
              <BevermannLieferVorschau deliveries={delivery.deliveries} allocations={delivery.allocations} positions={order.positions} money={money} />
              <section className="border-t border-black/15 px-4 py-4 sm:px-6" aria-label="Budgetbelastung">
                <h4 className="font-bold">Budgetbelastung netto</h4>
                <dl className="mt-2 grid max-w-md gap-1 text-sm">
                  {[...budgetAmounts].filter(([, cents]) => cents > 0).map(([filiale, cents]) => (
                    <div className="flex justify-between gap-3" key={filiale}><dt>{filiale}</dt><dd>{money(cents)}</dd></div>
                  ))}
                </dl>
              </section>
            </>
          ) : <>
          <div className="max-h-[50dvh] w-full overflow-auto" role="region" aria-label="Bevermann-Artikelpositionen" tabIndex={0}>
            <table className="w-full border-collapse text-sm">
              <thead className="sticky top-0 z-10 bg-[#f4f4f4]">
                <tr className="border-b border-black">
                  {articleColumns.map((column, index) => (
                    <th scope="col" key={column} className={`whitespace-nowrap px-3 py-3 ${index < 4 ? 'text-left' : 'text-right'}`}>{column}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {articles.map((article) => {
                  const position = positions.get(article.id);
                  const split = splits[article.id];
                  return (
                    <tr id={`bevermann-article-${article.id}`} tabIndex={-1} key={article.id}
                      className={`border-b border-black/10 ${highlightedArticle === article.id ? 'bg-[#fff1cc]' : 'even:bg-black/[0.02]'}`}>
                      <td className="whitespace-nowrap px-3 py-2">{article.ean ?? '—'}</td>
                      <td className="whitespace-nowrap px-3 py-2">{article.kunden_art_nr ?? '—'}</td>
                      <td className="px-3 py-2">
                        {article.supplier_article_no}
                        {supplierNumberCounts.get(article.supplier_article_no) > 1 && <span className="block text-xs font-semibold text-amber-900">Doppelt vergeben</span>}
                      </td>
                      <th scope="row" className="min-w-[220px] px-3 py-2 text-left font-semibold sm:min-w-[280px]">
                        {article.name}
                        {!article.orderable && <span className="block text-xs font-semibold text-red-700">Zentralfreigabe fehlt</span>}
                      </th>
                      <td className="px-3 py-2 text-right">{article.ve_stueck}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-right">{money(article.ek_cent)}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-right">{money(article.ek_cent * article.ve_stueck)}</td>
                      <td className="px-3 py-2 text-right">
                        {article.orderable ? (
                          <input type="text" inputMode="numeric" value={quantities[article.id] ?? ''} disabled={!branch}
                            aria-label={`Paletten für ${article.name}`}
                            onChange={(event) => changeQuantity(article.id, event.target.value)}
                            onKeyDown={(event) => { if (event.key === 'Enter') searchRef.current?.focus(); }}
                            className="min-h-10 w-20 rounded-md border border-black/20 bg-white px-2 text-right disabled:bg-black/5" />
                        ) : '—'}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right font-semibold">{money(position?.cents ?? 0)}</td>
                      <td className="px-3 py-2 text-right">
                        <button type="button" className="min-h-10 whitespace-nowrap rounded-lg border border-black/20 px-3 font-semibold disabled:opacity-40"
                          disabled={!branch || !position || splitBranches.length < 2}
                          aria-label={`Split für ${article.name}`}
                          onClick={() => setSplitArticle(article)}>
                          {split ? 'Split bearbeiten' : 'Split'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {delivery.hasSplit && (
            <fieldset className="flex flex-wrap gap-x-5 gap-y-2 border-t border-black/15 px-4 py-4 text-sm sm:px-6">
              <legend className="px-1 font-bold">Soll Bevermann an beide Filialen liefern?</legend>
              <label className="flex items-center gap-2">
                <input type="radio" name="bevermann-delivery" checked={deliveryMode === 'both'} onChange={() => setDeliveryMode('both')} />
                Ja, an beide Filialen
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" name="bevermann-delivery" checked={deliveryMode === 'internal'} onChange={() => setDeliveryMode('internal')} />
                Nein, nur an {branch}. Den Split intern verteilen.
              </label>
            </fieldset>
          )}
          </>}

          <footer className="sticky bottom-0 z-10 border-t border-black bg-white px-4 py-4 sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div role="status" className="text-sm font-semibold text-red-700">
                {!branch && (branches.length ? 'Bitte zuerst eine Filiale auswählen.' : 'Keine aktive Bestellfiliale zugeordnet.')}
                {branch && order.invalidQuantity && 'Bitte gültige ganze Palettenmengen eingeben.'}
                {branch && !order.invalidQuantity && order.pallets < minimum && `Die Bestellung muss mindestens ${minimum} Paletten enthalten.`}
                {delivery.errors.map((message) => <p key={message}>{message}</p>)}
                {preview && saveMessage && <span className="text-black">{saveMessage}</span>}
              </div>
              <div className="flex flex-wrap items-center gap-4 sm:gap-6">
                <div><div className="text-sm text-black/65">Gesamt Paletten</div><strong className="text-2xl">{order.pallets}</strong></div>
                <div><div className="text-sm text-black/65">Gesamtsumme netto</div><strong className="text-2xl">{money(order.totalCents)}</strong></div>
                {preview ? <>
                  <button type="button" className={button} onClick={() => { setPreview(false); setSaveMessage(''); }}>Bearbeiten</button>
                  <button type="button" className={button} onClick={saveDraft}>Entwurf speichern</button>
                  <button type="button" className={action} disabled={!canPreview} onClick={submitOrder}>Bestellung und Budgets buchen</button>
                </> : (
                  <button type="button" className={action} disabled={!canPreview} onClick={() => setPreview(true)}>Bestellvorschau öffnen</button>
                )}
              </div>
            </div>
          </footer>
        </>}
      </div>

      {splitArticle && (
        <SplitModal_Mellerud isOpen
          supplierName={lieferant.name} packageLabel="Palette"
          article={{ ...splitArticle, ek_einzel: splitArticle.ek_cent / 100, ek_pro_karton: splitArticle.ek_cent * splitArticle.ve_stueck / 100 }}
          sourceFiliale={branch}
          bestellteKartons={positions.get(splitArticle.id)?.quantity}
          existingSplitData={splits[splitArticle.id]}
          filialen={splitBranches}
          onClose={() => setSplitArticle(null)}
          onSave={(split) => {
            setSplits(({ [splitArticle.id]: _previous, ...rest }) => (
              split ? { ...rest, [splitArticle.id]: split } : rest
            ));
            setDeliveryMode('');
          }}
        />
      )}
    </dialog>
  );
}
