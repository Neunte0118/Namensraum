import type { PersonRecord } from '../types/namensraum';

export type MatchKind = 'full' | 'last' | 'first' | 'kana';

export interface ReplaceOptions {
  includeFullName: boolean;
  includeLastName: boolean;
  includeFirstName: boolean;
  includeKana: boolean;
  wrapBraces: boolean;
}

export interface NameMatch {
  key: string; // unique occurrence key: `${start}:${end}`
  start: number;
  end: number;
  matchedText: string;
  kind: MatchKind;
  candidates: PersonRecord[];
}

interface PatternEntry {
  text: string;
  kind: MatchKind;
  priority: number; // higher = preferred when same length
  candidates: PersonRecord[];
}

const EXISTING_ID_RE = /^\{?namensraum_[a-z0-9]{8}\}?/i;

function addPattern(
  map: Map<string, PatternEntry>,
  rawText: string,
  kind: MatchKind,
  priority: number,
  record: PersonRecord
): void {
  const text = rawText.trim();
  if (!text) return;

  const existing = map.get(text);
  if (existing) {
    if (!existing.candidates.some((c) => c.id === record.id)) {
      existing.candidates.push(record);
    }
    if (priority > existing.priority) {
      existing.priority = priority;
      existing.kind = kind;
    }
    return;
  }

  map.set(text, {
    text,
    kind,
    priority,
    candidates: [record],
  });
}

function buildPatternIndex(
  records: PersonRecord[],
  options: ReplaceOptions
): PatternEntry[] {
  const map = new Map<string, PatternEntry>();

  for (const rec of records) {
    const ln = rec.lastName.trim();
    const fn = rec.firstName.trim();
    const lk = rec.lastNameKana.trim();
    const fk = rec.firstNameKana.trim();

    if (options.includeFullName && ln && fn) {
      addPattern(map, `${ln}${fn}`, 'full', 40, rec);
      addPattern(map, `${ln} ${fn}`, 'full', 40, rec);
      addPattern(map, `${ln}\u3000${fn}`, 'full', 40, rec);
    }
    if (options.includeLastName && ln) {
      addPattern(map, ln, 'last', 25, rec);
    }
    if (options.includeFirstName && fn) {
      addPattern(map, fn, 'first', 20, rec);
    }

    if (options.includeKana) {
      if (options.includeFullName && lk && fk) {
        addPattern(map, `${lk}${fk}`, 'kana', 35, rec);
        addPattern(map, `${lk} ${fk}`, 'kana', 35, rec);
        addPattern(map, `${lk}\u3000${fk}`, 'kana', 35, rec);
      }
      if (options.includeLastName && lk) {
        addPattern(map, lk, 'kana', 15, rec);
      }
      if (options.includeFirstName && fk) {
        addPattern(map, fk, 'kana', 10, rec);
      }
    }
  }

  return Array.from(map.values()).sort(
    (a, b) => b.text.length - a.text.length || b.priority - a.priority
  );
}

/**
 * Scan text in a single longest-match-first pass.
 * Already-converted `namensraum_xxxxxxxx` tokens are skipped safely.
 */
export function findNameMatches(
  text: string,
  records: PersonRecord[],
  options: ReplaceOptions
): NameMatch[] {
  if (!text || records.length === 0) return [];
  const patterns = buildPatternIndex(records, options);
  if (patterns.length === 0) return [];

  // Bucket patterns by first character for fast lookup
  const byFirstChar = new Map<string, PatternEntry[]>();
  for (const entry of patterns) {
    const ch = entry.text[0];
    const bucket = byFirstChar.get(ch);
    if (bucket) bucket.push(entry);
    else byFirstChar.set(ch, [entry]);
  }

  const matches: NameMatch[] = [];
  let i = 0;

  while (i < text.length) {
    // Skip existing Namensraum ID tokens so repeated runs never double-match
    if (text[i] === 'n' || text[i] === 'N' || text[i] === '{') {
      const idMatch = EXISTING_ID_RE.exec(text.slice(i));
      if (idMatch) {
        i += idMatch[0].length;
        continue;
      }
    }

    const bucket = byFirstChar.get(text[i]);
    if (bucket) {
      let matched: PatternEntry | null = null;
      for (const entry of bucket) {
        if (text.startsWith(entry.text, i)) {
          matched = entry;
          break;
        }
      }
      if (matched) {
        const end = i + matched.text.length;
        matches.push({
          key: `${i}:${end}`,
          start: i,
          end,
          matchedText: matched.text,
          kind: matched.kind,
          candidates: matched.candidates,
        });
        i = end;
        continue;
      }
    }

    i++;
  }

  return matches;
}

export function formatReplacementId(id: string, wrapBraces: boolean): string {
  return wrapBraces ? `{${id}}` : id;
}

/**
 * Resolve which record ID should replace a given match.
 * Returns null if ambiguous and unselected, or explicitly skipped (`''`).
 */
export function resolveMatchId(
  match: NameMatch,
  selections: Record<string, string>
): string | null {
  if (Object.prototype.hasOwnProperty.call(selections, match.key)) {
    const chosen = selections[match.key];
    return chosen ? chosen : null;
  }
  if (match.candidates.length === 1) {
    return match.candidates[0].id;
  }
  return null;
}

/** Rebuild text replacing resolved matches cleanly in a single pass */
export function applyNameReplacements(
  text: string,
  matches: NameMatch[],
  selections: Record<string, string>,
  wrapBraces: boolean
): { result: string; replacedCount: number; skippedAmbiguousCount: number } {
  if (matches.length === 0) {
    return { result: text, replacedCount: 0, skippedAmbiguousCount: 0 };
  }

  let cursor = 0;
  let result = '';
  let replacedCount = 0;
  let skippedAmbiguousCount = 0;

  for (const match of matches) {
    result += text.slice(cursor, match.start);
    const chosenId = resolveMatchId(match, selections);
    if (chosenId) {
      result += formatReplacementId(chosenId, wrapBraces);
      replacedCount++;
    } else {
      result += match.matchedText;
      if (match.candidates.length > 1) {
        skippedAmbiguousCount++;
      }
    }
    cursor = match.end;
  }

  result += text.slice(cursor);
  return { result, replacedCount, skippedAmbiguousCount };
}
