// Read-only links to a composition (docs/PRD-cloud.md section 15). The token travels in
// the part of the address after `#`, which the browser never sends to any server and
// never repeats in a Referer header.

/** What the database makes: two random uuids without their dashes. */
const TOKEN = /^[0-9a-f]{64}$/;

/** The token in an address's fragment, or null when there is none worth asking for. */
export function shareToken(hash: string): string | null {
  const match = /^#share=([^&]*)$/.exec(hash);
  return match && TOKEN.test(match[1]!) ? match[1]! : null;
}

/** The address to hand out: this page, with the token after the `#`. */
export function shareUrl(token: string, here: Pick<Location, 'origin' | 'pathname'>): string {
  return `${here.origin}${here.pathname}#share=${token}`;
}
