import { describe, expect, it } from 'vitest';
import { shareToken, shareUrl } from './share';

const TOKEN = 'a'.repeat(32) + '0123456789abcdef'.repeat(2);

describe('share links', () => {
  it('finds the token after the #', () => {
    expect(TOKEN).toHaveLength(64);
    expect(shareToken(`#share=${TOKEN}`)).toBe(TOKEN);
  });

  it('ignores any other address', () => {
    for (const hash of [
      '',
      '#',
      '#share=',
      '#share=short',
      `#share=${TOKEN}0`,
      `#share=${TOKEN.toUpperCase()}`,
      `#share=${TOKEN}&x=1`,
      `#other=${TOKEN}`,
      `share=${TOKEN}`,
      '#share=../../etc/passwd',
      `#share=${'z'.repeat(64)}`,
    ])
      expect(shareToken(hash), hash).toBeNull();
  });

  it('puts the token after the #, where it is never sent to a server', () => {
    const url = shareUrl(TOKEN, { origin: 'https://stolash.filipnowakdev.pl', pathname: '/' });
    expect(url).toBe(`https://stolash.filipnowakdev.pl/#share=${TOKEN}`);
    expect(new URL(url).search).toBe('');
    expect(new URL(url).pathname).toBe('/');
  });
});
