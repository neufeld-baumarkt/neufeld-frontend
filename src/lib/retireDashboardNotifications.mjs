const stateKey = 'neufeld.dashboard-notifications.v1';
const workerPath = '/dashboard-notifications-sw.js';
const tagPrefix = 'neufeld-dashboard:';
const testDevicePrefix = 'neufeld.ahaus-dashboard-test.';

function removeEntries(storageName, matches) {
  let removed = false;
  try {
    const storage = globalThis[storageName];
    for (let index = storage.length - 1; index >= 0; index--) {
      const key = storage.key(index);
      if (key && matches(key)) {
        storage.removeItem(key);
        removed = true;
      }
    }
  } catch {
    // Storage may be unavailable in the current browser context.
  }
  return removed;
}

async function removeWorker(registration) {
  try {
    const notices = await registration.getNotifications();
    for (const notice of notices) {
      if (notice.tag.startsWith(tagPrefix)) notice.close();
    }
  } finally {
    await registration.unregister();
  }
}

export async function retireDashboardNotifications() {
  const hadDashboardData = removeEntries('localStorage', (key) => key === stateKey || key.startsWith(`${stateKey}.enabled.`));
  removeEntries('sessionStorage', (key) => key.startsWith(testDevicePrefix));

  const registration = await navigator.serviceWorker?.getRegistration('/').catch(() => null);
  const worker = registration?.active ?? registration?.waiting ?? registration?.installing;
  const ownsWorker = worker?.scriptURL === new URL(workerPath, window.location.origin).href;
  await Promise.allSettled([
    hadDashboardData || ownsWorker ? navigator.clearAppBadge?.() : undefined,
    ownsWorker ? removeWorker(registration) : undefined,
  ]);
}
