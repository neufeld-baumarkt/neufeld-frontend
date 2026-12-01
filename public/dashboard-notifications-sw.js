self.addEventListener('notificationclick', (event) => {
  if (!event.notification.tag.startsWith('neufeld-dashboard:')) return;
  event.notification.close();
  event.waitUntil((async () => {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const dashboard = clients.find((client) => new URL(client.url).pathname === '/start');
    if (dashboard) return dashboard.focus();
    return self.clients.openWindow('/start');
  })());
});
