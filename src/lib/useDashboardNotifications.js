import { useCallback, useEffect, useRef, useState } from 'react';
import { getUser } from './auth';
import {
  dashboardAccount,
  dashboardSystemNotificationsEnabled,
  setDashboardSystemNotifications,
  supportsDashboardSystemNotifications,
  syncDashboardNotifications,
} from './dashboardNotifications.mjs';

export function useDashboardNotifications(user, branch) {
  const owner = dashboardAccount(user);
  const scope = `${owner}:${user.role ?? ''}:${user.filiale ?? ''}:${branch ?? ''}`;
  const [enabled, setEnabled] = useState(() => dashboardSystemNotificationsEnabled(owner));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const sources = useRef({ scope, values: {} });
  if (sources.current.scope !== scope) sources.current = { scope, values: {} };

  useEffect(() => {
    setEnabled(dashboardSystemNotificationsEnabled(owner));
  }, [owner]);

  const sync = useCallback(() => {
    if (!owner) return;
    const snapshot = branch ? { ...sources.current.values } : {
      differences: {}, safeChecks: {}, rolls: {}, ...sources.current.values,
    };
    return syncDashboardNotifications(owner, snapshot, {
      scope,
      claim: document.hasFocus(),
      isCurrent: () => dashboardAccount(getUser()) === owner,
    });
  }, [branch, owner, scope]);

  useEffect(() => {
    void sync();
    window.addEventListener('focus', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      window.removeEventListener('focus', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [sync]);

  const report = useCallback((source, alerts) => {
    sources.current.values[source] = alerts;
    void sync();
  }, [sync]);

  async function toggle() {
    setBusy(true);
    setError('');
    try {
      const activated = await setDashboardSystemNotifications(owner, !enabled);
      setEnabled(activated);
      if (activated) await sync();
      if (!activated && !enabled) setError('Systemmeldungen sind in Chrome derzeit nicht erlaubt.');
    } catch (failure) {
      setError(failure.message || 'Systemmeldungen konnten nicht aktiviert werden.');
    } finally {
      setBusy(false);
    }
  }

  const inAhaus = user.filiale?.trim().toLowerCase() === 'ahaus';
  return { report, toggle, enabled, busy, error, canConfigure: Boolean(owner && (branch || inAhaus) && supportsDashboardSystemNotifications()) };
}
