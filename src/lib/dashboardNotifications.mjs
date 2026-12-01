const stateKey = 'neufeld.dashboard-notifications.v1';
const tagPrefix = 'neufeld-dashboard:';
const workerPath = '/dashboard-notifications-sw.js';
const emptyState = () => ({ owner: null, tiles: {}, shown: [] });
let pending = Promise.resolve();

export function dashboardAccount(user) {
  const id = Number(user?.id);
  return Number.isSafeInteger(id) && id > 0 ? String(id) : null;
}

function serialized(task) {
  const run = () => globalThis.navigator?.locks?.request(stateKey, task) ?? task();
  const next = pending.then(run);
  pending = next.catch(() => {});
  return pending;
}

function readState() {
  try {
    const state = JSON.parse(localStorage.getItem(stateKey));
    if (state && typeof state.tiles === 'object' && state.tiles && Array.isArray(state.shown)) return state;
  } catch {
    // Rebuild state from the next dashboard snapshot.
  }
  return emptyState();
}

async function setBadge(count) {
  if (count > 0) await navigator.setAppBadge?.(count);
  else await navigator.clearAppBadge?.();
}

export function supportsDashboardSystemNotifications() {
  const platform = navigator.userAgentData?.platform || navigator.userAgent;
  return /android/i.test(platform) && 'Notification' in window && 'serviceWorker' in navigator;
}

export function dashboardSystemNotificationsEnabled(owner) {
  try {
    return Boolean(owner && supportsDashboardSystemNotifications() && Notification.permission === 'granted'
      && localStorage.getItem(`${stateKey}.enabled.${owner}`) === 'true');
  } catch {
    return false;
  }
}

async function getWorker() {
  const registration = await navigator.serviceWorker?.getRegistration('/');
  const worker = registration?.active || registration?.waiting || registration?.installing;
  if (worker && new URL(worker.scriptURL).pathname === workerPath) return registration;
  return null;
}

async function closeMessages(registration, wanted = []) {
  if (!registration?.active) return;
  const notifications = await registration.getNotifications();
  for (const notification of notifications) {
    if (notification.tag.startsWith(tagPrefix) && !wanted.includes(notification.tag.slice(tagPrefix.length))) {
      notification.close();
    }
  }
}

export async function setDashboardSystemNotifications(owner, enabled) {
  if (!owner || !supportsDashboardSystemNotifications()) return false;
  const key = `${stateKey}.enabled.${owner}`;

  if (!enabled) {
    localStorage.removeItem(key);
    await serialized(async () => {
      const state = readState();
      if (state.owner !== owner) return;
      state.shown = [];
      localStorage.setItem(stateKey, JSON.stringify(state));
      await closeMessages(await getWorker());
    });
    return false;
  }

  if (await Notification.requestPermission() !== 'granted') return false;
  const registration = await navigator.serviceWorker.getRegistration('/');
  if (registration && !await getWorker()) {
    throw new Error('Der vorhandene Service Worker unterstützt diese Dashboard-Meldungen noch nicht.');
  }
  await navigator.serviceWorker.register(workerPath, { updateViaCache: 'none' });
  await navigator.serviceWorker.ready;
  localStorage.setItem(key, 'true');
  return true;
}

export function syncDashboardNotifications(owner, sources, { scope = owner, claim = false, isCurrent = () => true } = {}) {
  return serialized(async () => {
    if (!owner || !isCurrent()) return;
    const previous = readState();
    if (previous.owner !== owner && !claim) return;

    const sameScope = previous.owner === owner && previous.scope === scope;
    const tiles = sameScope ? { ...previous.tiles } : {};
    for (const [source, snapshot] of Object.entries(sources)) {
      if (snapshot !== null) tiles[source] = snapshot;
    }
    const open = Object.assign({}, ...Object.values(tiles));
    const active = Object.keys(open);
    const shown = sameScope ? previous.shown.filter((key) => Object.hasOwn(open, key)) : [];
    const state = { owner, scope, tiles, shown };
    localStorage.setItem(stateKey, JSON.stringify(state));

    await setBadge(active.length).catch(() => {});
    const registration = await getWorker();
    if (!registration?.active) return;

    const enabled = dashboardSystemNotificationsEnabled(owner);
    await closeMessages(registration, enabled && sameScope ? active : []);
    if (!enabled || !isCurrent()) return;

    for (const key of active) {
      if (shown.includes(key) || !isCurrent()) continue;
      try {
        await registration.showNotification('Neufeld Baumarkt', {
          body: open[key],
          badge: '/notification-badge-96.png',
          icon: '/app-icon-192.png',
          tag: `${tagPrefix}${key}`,
        });
        shown.push(key);
      } catch {
        // The next confirmed dashboard snapshot can retry.
      }
    }
    localStorage.setItem(stateKey, JSON.stringify(state));
  });
}

export function clearDashboardNotifications(owner) {
  return serialized(async () => {
    if (!owner || readState().owner !== owner) return;
    localStorage.removeItem(stateKey);
    await Promise.allSettled([setBadge(0), getWorker().then((registration) => closeMessages(registration))]);
  });
}
