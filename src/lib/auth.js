import { clearDashboardNotifications, dashboardAccount } from './dashboardNotifications.mjs';

export function saveAuthToken(token, role) {
  sessionStorage.setItem('token', token);
  sessionStorage.setItem('user', JSON.stringify({ role }));
}

export function getToken() {
  return sessionStorage.getItem('token');
}

// Ältere 3.0-Sitzungen speichern nur Name, Rolle und Filiale im Benutzerobjekt.
export function getUser() {
  try {
    const user = JSON.parse(sessionStorage.getItem('user'));
    if (!user || dashboardAccount(user)) return user;
    const payload = getToken()?.split('.')[1];
    if (!payload) return user;
    try {
      const account = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
      return dashboardAccount(account) ? { ...user, id: account.id } : user;
    } catch {
      return user;
    }
  } catch {
    return null;
  }
}

export function removeAuthSession() {
  const owner = dashboardAccount(getUser());
  sessionStorage.removeItem('token');
  sessionStorage.removeItem('user');
  return clearDashboardNotifications(owner);
}

export function getRole() {
  const user = sessionStorage.getItem('user');
  if (!user) return null;

  try {
    const parsed = JSON.parse(user);
    return parsed.role;
  } catch {
    return null;
  }
}

export function logout() {
  void removeAuthSession();
  sessionStorage.clear();
}
