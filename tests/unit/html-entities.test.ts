import { describe, expect, it } from 'vitest';
import { decodeHtmlEntities } from '@/lib/html-entities';

describe('lib/html-entities', () => {
  it('decodes named, decimal, and hex HTML entities into plain text', () => {
    expect(decodeHtmlEntities('Rock &amp; Roll &mdash; 90&#39;s &#x27;Classics&#x27;')).toBe(
      "Rock & Roll — 90's 'Classics'"
    );
    expect(decodeHtmlEntities('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;')).toBe(
      '<script>alert("x")</script>'
    );
    expect(decodeHtmlEntities('Late&nbsp;Night&hellip;')).toBe('Late Night…');
  });

  it('strips inline Spotify anchor tags while preserving label text', () => {
    const raw =
      'Featuring <a href="spotify:artist:123">Daft Punk</a> &amp; <a href="https://open.spotify.com">more</a>.';
    expect(decodeHtmlEntities(raw)).toBe('Featuring Daft Punk & more.');
  });

  it('safely ignores invalid/NUL/surrogate numeric entities', () => {
    expect(decodeHtmlEntities('ok&#0;bad&#xD800;end')).toBe('ok&#0;bad&#xD800;end');
    expect(decodeHtmlEntities(null)).toBe('');
    expect(decodeHtmlEntities(undefined)).toBe('');
    expect(decodeHtmlEntities('')).toBe('');
  });
});
