import katex from 'katex';
import type {DifficultyCode, QuestionRecord} from '../types';

export const DIFF_LABELS: Record<DifficultyCode, string> = {
  0: 'Easy',
  1: 'Medium',
  2: 'Hard',
};

const renderCache = new Map<string, string>();

const TOKEN_RE =
  /<math\b[\s\S]*?<\/math>|\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$([^$\n]+?)\$/gi;

const HTML_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

function decodeEntities(str: string): string {
  return str.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (match, ent: string) => {
    const lower = ent.toLowerCase();
    if (lower[0] === '#') {
      try {
        const cp = lower[1] === 'x' ? parseInt(lower.slice(2), 16) : parseInt(lower.slice(1), 10);
        return String.fromCodePoint(cp);
      } catch {
        return match;
      }
    }
    return HTML_ENTITIES[lower] ?? match;
  });
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (ch) => {
    switch (ch) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return ch;
    }
  });
}

const UNSAFE_ATTR_RE =
  /\s(?:on\w+|style|class|color|bgcolor|face|size|width|height|align|valign|srcset|sizes|border|cellpadding|cellspacing)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;

function renderLatex(tex: string, displayMode: boolean): string {
  const cleaned = decodeEntities(tex.replace(/<br\s*\/?>/gi, '\n')).trim();
  try {
    const rendered = katex.renderToString(cleaned, {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
    });
    return displayMode ? `<div class="mdisp">${rendered}</div>` : rendered;
  } catch {
    return `<code>${escapeHtml(cleaned)}</code>`;
  }
}

function renderToken(m: RegExpExecArray): string {
  if (m[0][0] === '<') {
    // Sanitize MathML tags to drop inline event/style attributes while keeping structure
    return m[0].replace(/<[a-zA-Z][^>]*>/g, (tag) => tag.replace(UNSAFE_ATTR_RE, ''));
  }
  if (m[1] !== undefined) return renderLatex(m[1], true);
  if (m[2] !== undefined) return renderLatex(m[2], true);
  if (m[3] !== undefined) return renderLatex(m[3], false);
  return renderLatex(m[4], false);
}

function sanitizeImageTag(tag: string): string {
  const srcMatch = tag.match(/\ssrc\s*=\s*"([^"]+)"/i) || tag.match(/\ssrc\s*=\s*'([^']+)'/i);
  const src = srcMatch ? srcMatch[1].trim() : '';
  // Allow only embedded data:image URIs (all 2,883 PYQ diagrams are base64 WebP)
  if (!/^data:image\/(webp|png|jpe?g|gif|svg\+xml);base64,/i.test(src)) {
    return '';
  }
  return `<img class="dg" src="${src}" alt="Question diagram" referrerpolicy="no-referrer" loading="lazy" />`;
}

function sanitizeHtmlSegment(segment: string, convertNewlines: boolean, compact: boolean): string {
  let out = segment
    .replace(/<(script|iframe|object|embed|style|link|meta)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|iframe|object|embed|style|link|meta)\b[^>]*\/?>/gi, '')
    .replace(/<img\b[^>]*>/gi, (tag) => sanitizeImageTag(tag))
    .replace(/<table\b[^>]*>([\s\S]*?)<\/table>/gi, (_full, inner: string) => {
      const cleanInner = inner.replace(/<([a-zA-Z][a-zA-Z0-9]*)\b[^>]*>/g, (t, name: string) => {
        const lower = name.toLowerCase();
        if (['tr', 'th', 'td', 'thead', 'tbody', 'tfoot', 'b', 'strong', 'i', 'em', 'sub', 'sup', 'br', 'p'].includes(lower)) {
          const spanAttrs = (t.match(/\s(?:colspan|rowspan)\s*=\s*(?:"\d+"|'\d+'|\d+)/gi) || []).join('');
          return `<${lower}${spanAttrs}>`;
        }
        return t.replace(UNSAFE_ATTR_RE, '');
      });
      return `<div class="tbw"><table class="mt">${cleanInner}</table></div>`;
    });

  // Strip unsafe attributes from remaining tags (skip already-sanitized img.dg and table.mt)
  out = out.replace(/<([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g, (full, tagName: string) => {
    const lower = tagName.toLowerCase();
    if (lower === 'img' || lower === 'table' || lower === 'div') {
      if (full.includes('class="dg"') || full.includes('class="tbw"') || full.includes('class="mt"')) {
        return full;
      }
    }
    if (lower === 'a') {
      return '<span>';
    }
    return full.replace(UNSAFE_ATTR_RE, '');
  });
  out = out.replace(/<\/a>/gi, '</span>');

  if (compact) {
    out = out.replace(/<br\s*\/?>/gi, ' ');
  } else if (convertNewlines) {
    out = out.replace(/\r?\n/g, '<br />');
  }
  return out;
}

export function renderRichMath(raw: string, compact = false): string {
  const input = String(raw ?? '');
  const cacheKey = `${compact ? 'c' : 'f'}:${input}`;
  const cached = renderCache.get(cacheKey);
  if (cached !== undefined) return cached;

  const hasBlockTags = /<(p|br|table|ul|ol|li|div|blockquote)\b/i.test(input);
  const convertNewlines = !hasBlockTags;

  let out = '';
  let lastIndex = 0;
  TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = TOKEN_RE.exec(input)) !== null) {
    out += sanitizeHtmlSegment(input.slice(lastIndex, match.index), convertNewlines, compact);
    out += renderToken(match);
    lastIndex = TOKEN_RE.lastIndex;
  }
  out += sanitizeHtmlSegment(input.slice(lastIndex), convertNewlines, compact);

  // Cap cache size to prevent unbounded growth during huge sessions
  if (renderCache.size > 4000) {
    renderCache.clear();
  }
  renderCache.set(cacheKey, out);
  return out;
}

export function judgeAnswer(
  q: Pick<QuestionRecord, 't' | 'k'>,
  response: string | number | null | undefined,
): {ok: boolean} | null {
  if (q.k === null || q.k === undefined || q.k === '') return null;
  if (response === null || response === undefined || String(response).trim() === '') return null;

  if (q.t === 0) {
    return {ok: Number(response) === Number(q.k)};
  }

  const keyStr = String(q.k).trim();
  const userStr = String(response).trim();
  if (userStr.replace(/\s+/g, '') === keyStr.replace(/\s+/g, '')) {
    return {ok: true};
  }
  const keyNum = Number(keyStr);
  const userNum = Number(userStr);
  if (!Number.isNaN(keyNum) && !Number.isNaN(userNum)) {
    return {ok: Math.abs(keyNum - userNum) <= 0.01};
  }
  return {ok: false};
}

export function formatShift(paper: string, year: number): string {
  const match = String(paper || '').match(/JEE Main (\d{4}) \((.+)\)/i);
  if (match) return `${match[1]} · ${match[2]}`;
  const cleaned = String(paper || '').replace(/^JEE Main /i, '').trim();
  return cleaned || String(year || '');
}

export function formatTimer(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
