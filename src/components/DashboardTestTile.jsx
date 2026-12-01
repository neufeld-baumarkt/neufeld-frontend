import { useEffect, useRef, useState } from 'react';
import { getToken } from '../lib/auth';
import { dashboardAccount } from '../lib/dashboardNotifications.mjs';

const origin = import.meta.env.VITE_API_URL;
const testMessage = 'Testmeldung Ahaus';

async function request(action, payload, signal) {
  const response = await fetch(`${origin}/api/dashboard-test/${action}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${getToken() || ''}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });
  if ([401, 403, 404].includes(response.status)) return null;
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || 'Der Testlauf ist gerade nicht verfügbar.');
  return result;
}

export default function DashboardTestTile({ user, onAlertsChange }) {
  const account = dashboardAccount(user);
  const eligible = Boolean(account && (user.role === 'Admin' || user.filiale?.trim().toLowerCase() === 'ahaus'));
  const deviceKey = `neufeld.ahaus-dashboard-test.${account}`;
  const [status, setStatus] = useState(undefined);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const requestId = useRef(0);
  const posting = useRef(false);
  const test = status?.test;

  useEffect(() => {
    if (!eligible) {
      setStatus(null);
      return;
    }

    const connection = new AbortController();
    let timer;
    async function refresh() {
      if (posting.current) {
        timer = window.setTimeout(refresh, 4_000);
        return;
      }
      const current = ++requestId.current;
      try {
        const result = await request('status', { deviceToken: sessionStorage.getItem(deviceKey) }, connection.signal);
        if (connection.signal.aborted) return;
        if (current === requestId.current) setStatus(result);
        if (!result) return;
      } catch {
        // The last confirmed state holds until the test expires.
      }
      if (!connection.signal.aborted) timer = window.setTimeout(refresh, 4_000);
    }
    void refresh();
    return () => {
      connection.abort();
      window.clearTimeout(timer);
    };
  }, [deviceKey, eligible]);

  useEffect(() => {
    if (status === undefined) return;
    onAlertsChange('ahausTest', test ? { [`ahaus-test:${test.id}`]: testMessage } : {});
    if (!test) return;
    const timer = window.setTimeout(() => {
      setStatus((current) => current?.test?.id === test.id ? { ...current, test: null } : current);
    }, Math.max(0, test.expiresAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [onAlertsChange, status, test]);

  async function act(action) {
    requestId.current++;
    posting.current = true;
    setBusy(true);
    setError('');
    try {
      let deviceToken = sessionStorage.getItem(deviceKey);
      if (action === 'join' && !deviceToken) {
        deviceToken = crypto.randomUUID();
        sessionStorage.setItem(deviceKey, deviceToken);
      }
      const result = await request(action, { code, deviceToken });
      setStatus(result);
      if (action === 'join' && result?.test) setCode('');
    } catch (failure) {
      setError(failure.message);
    } finally {
      posting.current = false;
      setBusy(false);
    }
  }

  if (!test && !status?.canStart && !status?.canJoin) return null;

  return (
    <section aria-labelledby="dashboard-test-title" className="w-full max-w-sm rounded-2xl border border-white/20 bg-[#353232] p-4 text-white">
      <h2 id="dashboard-test-title" className="text-lg font-black">{test ? testMessage : 'Ahaus-Testlauf'}</h2>
      {test && <p className="mt-1 text-sm text-white/75">Der Testhinweis verschwindet nach fünf Minuten.</p>}
      {test?.joinCode && <p className="mt-2 text-sm">Einmalcode fürs Filialtablet <code className="ml-1 font-bold">{test.joinCode}</code></p>}
      {test?.tabletJoined && <p className="mt-2 text-sm">Das Filialtablet ist verbunden.</p>}
      {status.canStart && (
        <button type="button" disabled={busy} onClick={() => act(test ? 'stop' : 'start')} className="mt-3 min-h-11 rounded-xl bg-white/10 px-3 text-sm font-bold">
          {test ? 'Test beenden' : 'Testmeldung starten'}
        </button>
      )}
      {status.canJoin && (
        <form className="mt-3 grid gap-2" onSubmit={(event) => { event.preventDefault(); void act('join'); }}>
          <label className="grid gap-1 text-sm font-bold">
            Einmalcode fürs Filialtablet
            <input autoComplete="off" autoCapitalize="characters" value={code} onChange={(event) => setCode(event.target.value)} required maxLength={12}
              pattern="[0-9A-Fa-f]{12}" className="min-h-11 w-full rounded-lg bg-white px-3 text-black" />
          </label>
          <button type="submit" disabled={busy} className="min-h-11 rounded-xl bg-white/10 px-3 text-sm font-bold">Teilnehmen</button>
        </form>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-red-200">{error}</p>}
    </section>
  );
}
