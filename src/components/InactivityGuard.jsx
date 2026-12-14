import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Clock3 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { getDeviceSession, getToken, logout, saveDeviceSession, subscribeAuth } from '../lib/auth';
import { inactivityState } from '../lib/inactivityPolicy.mjs';

const EVENTS = ['pointerdown', 'keydown', 'input'];
const ACTIVITY_INTERVAL_MS = 5000;
const STATUS_INTERVAL_MS = 60_000;
const API_ORIGIN = import.meta.env.VITE_API_URL;

export default function InactivityGuard() {
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  const token = useSyncExternalStore(subscribeAuth, getToken);
  const [warningSeconds, setWarningSeconds] = useState(0);
  const [verification, setVerification] = useState('');
  const actions = useRef(null);

  useEffect(() => {
    setWarningSeconds(0);
    setVerification('');
    if (!token) return undefined;
    const lifetime = new AbortController();
    const isCurrent = () => !lifetime.signal.aborted && getToken() === token;
    let countdown;
    let activityTimer;
    let activityInFlight = false;
    let statusInFlight = false;
    let verifying = false;
    let verifyOnFailure = false;
    let lastSentAt = -Infinity;
    let pendingActivityAt = null;

    function signOut(reason) {
      if (!isCurrent()) return;
      logout({ notifyServer: false });
      setWarningSeconds(0);
      setVerification('');
      navigateRef.current('/', { replace: true, state: { reason } });
    }

    function repaint() {
      window.clearTimeout(countdown);
      if (!isCurrent()) return;
      const state = inactivityState(getDeviceSession());
      if (state.expired) {
        // A genuine interaction sent before the deadline may still be awaiting confirmation.
        if (activityInFlight) return;
        signOut(state.expired);
        return;
      }
      setWarningSeconds(state.warningSeconds || 0);
      if (Number.isFinite(state.nextCheckMs)) countdown = window.setTimeout(repaint, Math.max(1, state.nextCheckMs));
      return state;
    }

    async function request(activity = false) {
      const controller = new AbortController();
      const abort = () => controller.abort();
      lifetime.signal.addEventListener('abort', abort, { once: true });
      const timeout = window.setTimeout(abort, 8000);
      let response;
      let payload;
      try {
        response = await fetch(`${API_ORIGIN}/api/session${activity ? '/activity' : ''}`, {
          method: activity ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}` }, signal: controller.signal,
        });
        payload = await response.json().catch(() => ({}));
      } finally {
        window.clearTimeout(timeout);
        lifetime.signal.removeEventListener('abort', abort);
      }
      if (!isCurrent()) return false;
      if (response.status === 401) {
        signOut(payload.code === 'SESSION_IDLE' ? 'inactive' : 'ended');
        return false;
      }
      if (!response.ok || !payload.deviceSession) throw new Error('Die Sitzung konnte nicht geprüft werden.');
      saveDeviceSession(token, payload.deviceSession);
      return true;
    }

    async function checkSession(resumeCheck = false) {
      if (!isCurrent() || document.visibilityState !== 'visible') return;
      const state = repaint();
      if (!isCurrent()) return;
      if (resumeCheck) {
        verifyOnFailure = true;
        // A session with a known, unexpired deadline can keep accepting input during the check.
        if (verifying || !Number.isFinite(state?.nextCheckMs)) {
          verifying = true;
          setVerification('checking');
        }
      }
      if (statusInFlight) return;
      statusInFlight = true;
      try {
        if (await request()) {
          verifying = false;
          setVerification('');
        }
      } catch {
        if ((verifying || verifyOnFailure) && isCurrent()) {
          verifying = true;
          setVerification('unavailable');
        }
      } finally {
        statusInFlight = false;
        verifyOnFailure = false;
      }
    }

    function sendPendingActivity() {
      window.clearTimeout(activityTimer);
      if (pendingActivityAt === null || activityInFlight || verifying || !isCurrent()
          || document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - pendingActivityAt > ACTIVITY_INTERVAL_MS || inactivityState(getDeviceSession(), now).expired) {
        pendingActivityAt = null;
        repaint();
        return;
      }
      const wait = ACTIVITY_INTERVAL_MS - (now - lastSentAt);
      if (wait > 0) {
        activityTimer = window.setTimeout(sendPendingActivity, wait);
        return;
      }
      pendingActivityAt = null;
      lastSentAt = now;
      activityInFlight = true;
      void request(true).catch(() => {}).finally(() => {
        activityInFlight = false;
        repaint();
        sendPendingActivity();
      });
    }

    function userActivity(event) {
      const native = event.nativeEvent || event;
      if (!native.isTrusted || verifying || !isCurrent() || document.visibilityState !== 'visible') return;
      pendingActivityAt = Date.now();
      sendPendingActivity();
    }

    function resume() {
      pendingActivityAt = null;
      window.clearTimeout(activityTimer);
      void checkSession(true);
    }

    actions.current = { userActivity, retry: resume };
    const unsubscribe = subscribeAuth(repaint);
    EVENTS.forEach(name => window.addEventListener(name, userActivity, { passive: true }));
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('pageshow', resume);
    window.addEventListener('focus', resume);
    const poll = window.setInterval(() => { void checkSession(); }, STATUS_INTERVAL_MS);
    if (getDeviceSession()) repaint();
    else resume();
    return () => {
      lifetime.abort();
      actions.current = null;
      unsubscribe();
      window.clearTimeout(countdown);
      window.clearTimeout(activityTimer);
      window.clearInterval(poll);
      EVENTS.forEach(name => window.removeEventListener(name, userActivity));
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('pageshow', resume);
      window.removeEventListener('focus', resume);
    };
  }, [token]);

  if (!token) return null;
  if (verification) return <div className="fixed inset-0 z-[1000001] grid place-items-center bg-black/90 p-4 text-white" role="dialog" aria-modal="true" aria-label="Sitzung prüfen">
    <div className="rounded-2xl bg-[#242122] p-6 text-center">
      {verification === 'checking' ? <p role="status">Sitzung wird geprüft …</p> : <>
        <p role="alert">Die Sitzung konnte nicht geprüft werden. Prüfe die Verbindung.</p>
        <button type="button" className="mt-4 min-h-11 rounded-xl bg-white px-4 font-bold text-black" onClick={() => actions.current?.retry()}>Erneut prüfen</button>
      </>}
    </div>
  </div>;
  if (!warningSeconds) return null;
  return <div className="fixed inset-x-3 top-3 z-[1000000] mx-auto max-w-xl rounded-2xl border-2 border-amber-400 bg-amber-50 p-4 text-amber-950 shadow-2xl">
    <div className="flex items-center gap-3"><Clock3 className="shrink-0" size={30} aria-hidden="true"/>
      <div><strong className="block text-lg">Automatische Abmeldung in {warningSeconds} Sekunden</strong>
        <span className="sr-only" role="status">Die Sitzung endet wegen Inaktivität. Du kannst angemeldet bleiben.</span>
      </div>
    </div>
    <button type="button" className="mt-3 min-h-11 rounded-xl bg-amber-900 px-4 font-bold text-white" onClick={(event) => actions.current?.userActivity(event)}>Angemeldet bleiben</button>
  </div>;
}
