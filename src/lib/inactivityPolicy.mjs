export const INACTIVITY_WARNING_MS = 10_000;

export function inactivityState(session, now = Date.now()) {
  const serverTime = Date.parse(session?.serverTime);
  const receivedAt = session?.receivedAt;
  const deadline = (value) => value == null ? Infinity : receivedAt + Date.parse(value) - serverTime;
  const idleDeadline = deadline(session?.idleExpiresAt);
  const absoluteDeadline = deadline(session?.expiresAt);
  const nextDeadline = Math.min(idleDeadline, absoluteDeadline);
  if (!Number.isFinite(nextDeadline)) return { nextCheckMs: Infinity };
  if (nextDeadline <= now) return { expired: idleDeadline <= absoluteDeadline ? 'inactive' : 'ended', nextCheckMs: Infinity };
  const remaining = nextDeadline - now;
  if (absoluteDeadline < idleDeadline) return { nextCheckMs: remaining };
  if (remaining > INACTIVITY_WARNING_MS) return { nextCheckMs: remaining - INACTIVITY_WARNING_MS };
  const warningSeconds = Math.ceil(remaining / 1000);
  return { warningSeconds, nextCheckMs: remaining - (warningSeconds - 1) * 1000 };
}
