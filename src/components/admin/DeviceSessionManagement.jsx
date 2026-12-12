import { useState } from 'react';

const TYPES = { desktop: 'Computer', tablet: 'Tablet', mobile: 'Smartphone', unknown: 'Unbekannt' };
const STATUSES = {
  active: 'Angemeldet', idle: 'Wegen Inaktivität abgemeldet', expired: 'Abgelaufen',
  logout: 'Abgemeldet', revoked: 'Beendet',
};
const inputClass = 'min-h-11 rounded-xl border border-white/25 bg-black/50 px-3 text-white';
const buttonClass = 'min-h-11 rounded-xl border border-white/25 px-4 font-bold text-white disabled:opacity-40';
const displayTime = (value) => new Date(value).toLocaleString('de-DE', { timeZone: 'Europe/Berlin' });

function Device({ sessions, currentSessionId, mutate, reload }) {
  const first = sessions[0];
  const [name, setName] = useState(first.deviceName || '');
  const [autoLogoutEnabled, setAutoLogoutEnabled] = useState(first.autoLogoutEnabled);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function update(path, method, body) {
    setBusy(true);
    setError('');
    try { await mutate(path, method, body); await reload(); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  return <section className="space-y-4 rounded-2xl border border-white/15 p-4">
    <header>
      <h3 className="text-xl font-bold">{first.deviceName || TYPES[first.deviceType]}</h3>
      <div className="break-all text-sm text-white/65">Geräte-ID {first.deviceId}</div>
    </header>
    <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
      event.preventDefault();
      void update(`/api/admin/devices/${first.deviceId}`, 'PATCH', { name, autoLogoutEnabled });
    }}>
      <label className="grid gap-1 text-sm">Gerätename
        <input className={inputClass} value={name} onChange={(event) => setName(event.target.value)} maxLength={80} />
      </label>
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" checked={autoLogoutEnabled} onChange={(event) => setAutoLogoutEnabled(event.target.checked)} />
        Automatische Abmeldung
      </label>
      <button className={buttonClass} type="submit" disabled={busy || (name === (first.deviceName || '') && autoLogoutEnabled === first.autoLogoutEnabled)}>Speichern</button>
    </form>
    {error && <p role="alert" className="text-red-300">{error}</p>}
    <ul className="divide-y divide-white/15">
      {sessions.map((session) => <li key={session.id} className="grid gap-2 py-3 text-sm sm:grid-cols-[1fr_auto]">
        <div>
          <strong>{session.userName} · {session.filiale || 'Keine Filiale'}</strong>
          <div className="text-white/75">{TYPES[session.deviceType]} · {session.browser}{session.isPwa ? ' · PWA' : ' · Browser'}</div>
          <div className="text-white/65">Anmeldung {displayTime(session.signedInAt)} · Letzte Aktivität {displayTime(session.lastActivityAt)}</div>
          <div>{STATUSES[session.status]}{session.id === currentSessionId && ' · Eigene Sitzung'}</div>
        </div>
        {session.status === 'active' && <button className={buttonClass} type="button" disabled={busy} onClick={() => update(
          `/api/admin/device-sessions/${session.id}`, 'DELETE'
        )}>Sitzung beenden</button>}
      </li>)}
    </ul>
  </section>;
}

export default function DeviceSessionManagement({ data, mutate, reload }) {
  const devices = new Map();
  for (const session of data?.sessions || []) {
    if (!devices.has(session.deviceId)) devices.set(session.deviceId, []);
    devices.get(session.deviceId).push(session);
  }
  if (!devices.size) return <p>Es wurden noch keine Gerätesitzungen registriert.</p>;
  return <div className="space-y-4">{Array.from(devices, ([id, sessions]) => (
    <Device key={id} sessions={sessions} currentSessionId={data.currentSessionId} mutate={mutate} reload={reload} />
  ))}</div>;
}
