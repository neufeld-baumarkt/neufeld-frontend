import { activeCashBusinessDate } from './cashBusinessDate.mjs';
import { workflowDraftPath, workflowDraftPayload } from './workflowDraft.mjs';

const baseUrl = () => import.meta.env.VITE_API_URL;
const token = () => sessionStorage.getItem('token');

async function request(path, options = {}, branch = '') {
  const response = await fetch(`${baseUrl()}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token()}`,
      ...(branch ? { 'X-Cash-Branch': branch } : {}),
      ...(activeCashBusinessDate() ? { 'X-Cash-Business-Date': activeCashBusinessDate() } : {}),
      ...(options.headers || {}),
    },
  }).catch((error) => {
    if (error.name === 'AbortError' || error.name === 'TimeoutError') throw error;
    throw new Error('Der Server ist nicht erreichbar. Bitte prüft die Verbindung und versucht es erneut.', { cause: error });
  });
  const payload = await response.json().catch((error) => {
    if (error.name === 'AbortError' || error.name === 'TimeoutError') throw error;
    if (response.ok) throw new Error('Die Serverbestätigung konnte nicht gelesen werden. Bitte prüft die Verbindung und versucht es erneut.', { cause: error });
    return null;
  });
  if (!response.ok) {
    const error = new Error(payload?.message || 'Die Kassenabrechnung konnte nicht verarbeitet werden.');
    error.status = response.status;
    error.code = payload?.code || null;
    throw error;
  }
  return payload;
}

async function watchCashStatus(path, signal, onChange, branch) {
  const response = await fetch(`${baseUrl()}${path}`, {
    headers: { ...(branch ? { 'X-Cash-Branch':branch } : {}), Authorization: `Bearer ${token()}` },
    signal,
  });
  if (response.status === 403) return false;
  if (!response.ok || !response.body) throw new Error('Tresorstatus konnte nicht geladen werden.');
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      const lines = (buffer + value).split('\n');
      buffer = lines.pop();
      for (const line of lines) {
        if (line && !signal.aborted) onChange(JSON.parse(line));
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  return true;
}

export const kassenabrechnungApi = {
  manualSalesDay(businessDate, signal) {
    return request(`/api/tageskasse/dashboard/manual-sales/day/${encodeURIComponent(businessDate)}`,
      { signal, cache: 'no-store' });
  },
  saveManualSalesDay(businessDate, entries) {
    return request(`/api/tageskasse/dashboard/manual-sales/day/${encodeURIComponent(businessDate)}`,
      { method: 'PUT', body: JSON.stringify({ entries }) });
  },
  branchSales({ branchId, businessDate, period }, signal) {
    const query = new URLSearchParams({ businessDate, period });
    return request(`/api/tageskasse/dashboard/daily-sales/${encodeURIComponent(branchId)}?${query}`, { signal, cache: 'no-store' });
  },
  dailySales(businessDate, signal) {
    const query = businessDate ? '?' + new URLSearchParams({ businessDate }) : '';
    return request('/api/tageskasse/dashboard/daily-sales' + query, { signal, cache: 'no-store' });
  },
  dailyRevenueDifferences(signal) {
    return request('/api/tageskasse/daily-revenue-differences', { signal, cache:'no-store' });
  },
  correctDailyRevenue(id, payload) {
    return request(`/api/tageskasse/daily-revenue-differences/${encodeURIComponent(id)}`,
      { method:'PUT', body:JSON.stringify(payload) });
  },
  bankReleaseDays(branch) {
    return request('/api/tageskasse/bank-releases', { cache:'no-store' }, branch);
  },
  bankReleaseDay(branch, dayId) {
    return request(`/api/tageskasse/bank-releases/${encodeURIComponent(dayId)}`, { cache:'no-store' }, branch);
  },
  releaseToBank(branch, dayId, payload) {
    return request(`/api/tageskasse/bank-releases/${encodeURIComponent(dayId)}`, { method:'POST', body:JSON.stringify(payload) }, branch);
  },
  independentRecountContext(branch) {
    return request('/api/tageskasse/independent-recounts/context', { cache:'no-store' }, branch);
  },
  independentRecounts(branch) {
    return request('/api/tageskasse/independent-recounts', { cache:'no-store' }, branch);
  },
  saveIndependentRecount({ branch, ...payload }) {
    return request('/api/tageskasse/independent-recounts', { method:'POST', body:JSON.stringify(payload) }, branch);
  },
  coinPickupContext(branch) {
    return request('/api/tageskasse/coin-pickups/context', { cache:'no-store' }, branch);
  },
  previewCoinPickup(payload, branch) {
    return request('/api/tageskasse/coin-pickups/preview', { method:'POST', body:JSON.stringify(payload) }, branch);
  },
  saveCoinPickup(payload, branch) {
    return request('/api/tageskasse/coin-pickups', { method:'POST', body:JSON.stringify(payload) }, branch);
  },
  coinPickupReports(branch) {
    return request('/api/tageskasse/coin-pickups', { cache:'no-store' }, branch);
  },
  watchPending(branch, signal, onChange, includeBank = false) {
    return watchCashStatus(`/api/tageskasse/safe-counts/pending${includeBank ? '?includeBank=true' : ''}`, signal, onChange, branch);
  },
  watchDifferences(signal, onChange) {
    return watchCashStatus('/api/tageskasse/safe-differences/changes', signal, onChange);
  },
  safeDifferences(signal) {
    return request('/api/tageskasse/safe-differences', { signal });
  },
  resolveSafeDifference(id, payload) {
    return request(`/api/tageskasse/safe-differences/${encodeURIComponent(id)}/resolve`, { method:'POST', body:JSON.stringify(payload) });
  },
  latestRolls(signal) {
    return request('/api/tageskasse/safe-counts/latest-rolls', { signal });
  },
  async calculate(workflow, payload, branch, signal) {
    const response = await request(`/api/tageskasse/calculations/${encodeURIComponent(workflow)}`, {
      method:'POST', body:JSON.stringify(payload || {}), signal,
    }, branch);
    return response.calculation;
  },
  async loadWorkflowDraft(workflowType, branch) {
    const response = await request(`/api/tageskasse${workflowDraftPath({ workflowType })}`, {}, branch);
    return response.draft || null;
  },
  async saveWorkflowDraft(workflowType, payload, branch) {
    const response = await request(`/api/tageskasse${workflowDraftPath({ workflowType })}`, {
      method:'PUT', body:JSON.stringify(workflowDraftPayload({ ...payload, branch })),
    }, branch);
    return response.draft;
  },
  async closeWorkflowDraft(workflowType, { status, expectedRevision }, branch) {
    const response = await request(`/api/tageskasse${workflowDraftPath({ workflowType })}/close`, {
      method:'POST', body:JSON.stringify({ status, expectedRevision }),
    }, branch);
    return response.draft;
  },
  async employees(branch) {
    const payload = await request('/api/tageskasse/employees', {}, branch);
    return payload.employees || [];
  },
  async closingContext({ drawerNumber, proofToken, responsibleEmployeeId }, branch) {
    const payload = await request('/api/tageskasse/closing-context', {
      method: 'POST',
      body: JSON.stringify({ drawerNumber, proofToken, responsibleEmployeeId }),
    }, branch);
    return payload;
  },
  async saveClosing(payload, branch) {
    const response = await request('/api/tageskasse/closings', {
      method: 'POST',
      body: JSON.stringify(payload),
    }, branch);
    return response.closing;
  },
  async listClosings(branch, businessDate = '') {
    const suffix = businessDate ? `?businessDate=${encodeURIComponent(businessDate)}` : '';
    return request(`/api/tageskasse/closings${suffix}`, {}, branch);
  },
  async dayOverview(branch) {
    return request('/api/tageskasse/day-overview', {}, branch);
  },
  async closing(closingId, branch) {
    return request(`/api/tageskasse/closings/${encodeURIComponent(closingId)}`, {}, branch);
  },
  async correctClosing(closingId, payload, branch) {
    const response = await request(`/api/tageskasse/closings/${encodeURIComponent(closingId)}/corrections`, {
      method:'POST', body:JSON.stringify(payload),
    }, branch);
    return response.correction;
  },
  async safeContext(countType, branch) {
    return request(`/api/tageskasse/safe-counts/context?type=${encodeURIComponent(countType)}`, {}, branch);
  },
  async saveSafeCount(payload, branch) {
    const response = await request('/api/tageskasse/safe-counts', {
      method:'POST', body:JSON.stringify(payload),
    }, branch);
    return response.safeCount;
  },
  dayCloseRollout() {
    return request('/api/tageskasse/day-close/rollout', { signal: AbortSignal.timeout(6000) });
  },
  async dayCloseContext(branch, businessDate) {
    const options = businessDate ? { headers: { 'X-Cash-Business-Date': businessDate } } : {};
    const response = await request('/api/tageskasse/day-close/context', options, branch);
    return response.context;
  },
  async finalizeDay(payload, branch) {
    const response = await request('/api/tageskasse/day-close/finalize', {
      method:'POST', body:JSON.stringify(payload),
    }, branch);
    return response.report;
  },
  async finalizedDays(branch) {
    const response = await request('/api/tageskasse/business-days', {}, branch);
    return response.days || [];
  },
  async finalizedDay(businessDate, branch) {
    const response = await request(`/api/tageskasse/business-days/${encodeURIComponent(businessDate)}`, {}, branch);
    return response.report;
  },
  async listSafeCounts(branch) {
    const response = await request('/api/tageskasse/safe-counts', {}, branch);
    return response.counts || [];
  },
  async openDepositReceipts(branch) {
    return request('/api/tageskasse/deposit-receipts/open', {}, branch);
  },
  async confirmDepositReceipt(payload, branch) {
    return request('/api/tageskasse/deposit-receipts/confirm', {
      method:'POST', body:JSON.stringify(payload),
    }, branch);
  },
};
