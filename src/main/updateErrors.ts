export type UpdateErrorKind = 'offline' | 'no-release' | 'rate-limit' | 'other';

/** Sorts a raw updater error message into something the user can act on. */
export function classifyUpdateError(message: string): UpdateErrorKind {
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|ECONNRESET|EAI_AGAIN|ENETUNREACH|ERR_INTERNET_DISCONNECTED|ERR_NETWORK|ERR_NAME_NOT_RESOLVED|ERR_CONNECTION|socket hang up|getaddrinfo/i.test(message)) return 'offline';
  if (/rate limit|\b403\b/i.test(message)) return 'rate-limit';
  if (/\b404\b|cannot find latest|no published versions|latest\.yml/i.test(message)) return 'no-release';
  return 'other';
}
