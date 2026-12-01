// OpenPlay API helpers — thin wrapper over the platform's authenticated `api` helper.
// The client never decides outcomes: it sends choices + a unique requestId and renders the server's answer.

/** Unique id per user action; the server replays the same answer if a request is retried. */
export const newRequestId = (): string =>
  (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}-${performance.now().toString(36)}`).replace(/[^A-Za-z0-9_-]/g, '');

export const openplayPath = (game: string, action: string) => `/api/openplay/${game}/${action}`;

export const money = (n: number) => n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
