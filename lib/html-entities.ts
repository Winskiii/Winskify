/**
 * Safely decodes HTML entities returned in Spotify playlist descriptions into plain text.
 * Output MUST always be rendered as React text (never dangerouslySetInnerHTML).
 */

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  copy: '©',
  reg: '®',
  trade: '™',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  bull: '•',
  middot: '·',
};

const ENTITY_REGEX = /&(?:#x([0-9a-fA-F]{1,6})|#([0-9]{1,7})|([a-zA-Z][a-zA-Z0-9]{1,15}));/g;

function decodeCodePoint(codePoint: number, fallback: string): string {
  // Reject NUL, surrogates, and out-of-range Unicode scalars
  if (
    !Number.isInteger(codePoint) ||
    codePoint <= 0 ||
    codePoint > 0x10ffff ||
    (codePoint >= 0xd800 && codePoint <= 0xdfff)
  ) {
    return fallback;
  }
  // Reject ASCII control characters other than tab/newline
  if (codePoint < 0x20 && codePoint !== 0x09 && codePoint !== 0x0a) {
    return '';
  }
  try {
    return String.fromCodePoint(codePoint);
  } catch {
    return fallback;
  }
}

/**
 * Decodes HTML entities into plain text without interpreting HTML tags.
 * Also strips any inline `<a>` markup Spotify sometimes injects into editorial descriptions
 * while preserving the anchor text.
 */
export function decodeHtmlEntities(input: string | null | undefined): string {
  if (!input) return '';

  // Strip simple HTML anchor tags Spotify sometimes includes in editorial descriptions,
  // preserving inner text only (never rendered as HTML).
  const withoutTags = input.replace(/<\/?a(?:\s[^>]*)?>/gi, '');

  return withoutTags.replace(
    ENTITY_REGEX,
    (match, hex: string | undefined, dec: string | undefined, named: string | undefined) => {
      if (hex !== undefined) {
        return decodeCodePoint(Number.parseInt(hex, 16), match);
      }
      if (dec !== undefined) {
        return decodeCodePoint(Number.parseInt(dec, 10), match);
      }
      if (named !== undefined) {
        const lower = named.toLowerCase();
        if (Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, lower)) {
          return NAMED_ENTITIES[lower] ?? match;
        }
      }
      return match;
    }
  );
}
