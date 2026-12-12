/**
 * Pure sanitizer that guarantees AI answers never repeat creator attribution
 * phrases (e.g., "JEE CRUSH by Jaswant P", "by P Jaswant") or unwanted third-party labels.
 */
export function sanitizeAiAnswer(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';

  let cleaned = raw;

  // Strip phrases like "inside JEE CRUSH ♥️ by Jaswant P", "JEE CRUSH by P. Jaswant", etc.
  cleaned = cleaned.replace(
    /\b(?:inside\s+|in\s+|from\s+|on\s+)?JEE\s*CRUSH(?:\s*2\.0)?\s*[♥♥️❤️]*\s*(?:created\s+)?by\s+(?:P\.?\s*)?Jaswant(?:\s*P\.?)?(?:\s*\([^)]*\))?/gi,
    'this JEE study guide',
  );

  // Strip standalone creator credit phrases if an LLM inserts them into an answer
  cleaned = cleaned.replace(
    /\b(?:created|built|made|developed)\s+by\s+(?:P\.?\s*)?Jaswant(?:\s*P\.?)?(?:\s*\([^)]*\))?/gi,
    '',
  );

  // Strip any stray direct mentions of "P Jaswant" / "Jaswant P" / "Jaswant"
  cleaned = cleaned.replace(/\b(?:by\s+)?(?:P\.?\s+Jaswant|Jaswant\s+P\.?|Jaswant)\b/gi, '');

  // Strip any stray ExamSIDE branding inside AI answers
  cleaned = cleaned.replace(/\bexamside\b/gi, 'JEE Main Archive');

  // Clean up double spaces or awkward punctuation left after removal
  cleaned = cleaned
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/\(\s*\)/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return cleaned;
}
