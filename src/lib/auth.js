const SESSION_KEY = 'neufeld.device-session';
const AUTH_EVENT = 'neufeld:auth';
let temporaryInstallationKey;

export function getInstallationKey() {
  try {
    const stored = localStorage.getItem('neufeld.device-installation');
    if (stored) return stored;
    const key = crypto.randomUUID();
    localStorage.setItem('neufeld.device-installation', key);
    return key;
  } catch {
    temporaryInstallationKey ||= crypto.randomUUID();
    return temporaryInstallationKey;
  }
}

export function subscribeAuth(listener) {
  window.addEventListener(AUTH_EVENT, listener);
  return () => window.removeEventListener(AUTH_EVENT, listener);
}

export function getDeviceSession() {
  try { return JSON.parse(sessionStorage.getItem(SESSION_KEY)); }
  catch { return null; }
}

export function saveDeviceSession(token, session) {
  if (!session?.id || getToken() !== token) return;
  const previous = getDeviceSession();
  if (previous?.id === session.id && (previous.revision > session.revision
      || (previous.revision === session.revision && Date.parse(previous.serverTime) > Date.parse(session.serverTime)))) return;
  sessionStorage.setItem(SESSION_KEY, JSON.stringify({ ...session, receivedAt: Date.now() }));
  window.dispatchEvent(new Event(AUTH_EVENT));
}

export function saveAuthSession(token, user, deviceSession) {
  if (getToken() !== token) sessionStorage.removeItem(SESSION_KEY);
  sessionStorage.setItem('token', token);
  sessionStorage.setItem('user', JSON.stringify(user));
  if (deviceSession) saveDeviceSession(token, deviceSession);
  else window.dispatchEvent(new Event(AUTH_EVENT));
}

export function saveAuthToken(token, role) {
  saveAuthSession(token, { role });
}

export function getToken() {
  return sessionStorage.getItem('token');
}

export function getRole() {
  return getUser()?.role || null;
}

export function getUser() {
  const user = sessionStorage.getItem('user');
  if (!user) return null;

  try {
    return JSON.parse(user);
  } catch {
    return null;
  }
}

export function logout({ notifyServer = true } = {}) {
  const token = getToken();
  sessionStorage.removeItem('token');
  sessionStorage.removeItem('user');
  sessionStorage.removeItem(SESSION_KEY);
  window.dispatchEvent(new Event(AUTH_EVENT));
  if (token && notifyServer) {
    void fetch(`${import.meta.env.VITE_API_URL}/api/session/logout`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}` }, keepalive: true,
    }).catch(() => {});
  }
}
