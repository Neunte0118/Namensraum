export const NAMENSRAUM_ID_REGEX = /^namensraum_[a-z0-9]{8}$/;

function randomHex8(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 8).toLowerCase();
  }
  const bytes = new Uint8Array(4);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 4; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Generate a unique identifier in the format `namensraum_XXXXXXXX`,
 * using the first 8 characters of a UUIDv4 (lowercase alphanumeric).
 */
export function generateNamensraumId(existingIds: Iterable<string> = []): string {
  const taken = new Set(existingIds);
  for (let attempt = 0; attempt < 100; attempt++) {
    const candidate = `namensraum_${randomHex8()}`;
    if (!taken.has(candidate)) {
      return candidate;
    }
  }
  // Extremely unlikely fallback using random base36
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let suffix = '';
  for (let i = 0; i < 8; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `namensraum_${suffix}`;
}

export function generateGroupId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `grp_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  }
  return `grp_${Date.now().toString(36)}_${randomHex8()}`;
}

export function normalizeNamensraumId(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function isValidNamensraumId(id: string): boolean {
  return NAMENSRAUM_ID_REGEX.test(id);
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${y}/${m}/${d} ${hh}:${mm}`;
}

export function formatDateShort(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}/${m}/${d}`;
}

export function toFullDisplayName(lastName: string, firstName: string): string {
  return [lastName.trim(), firstName.trim()].filter(Boolean).join(' ');
}

export function toFullKana(lastNameKana: string, firstNameKana: string): string {
  return [lastNameKana.trim(), firstNameKana.trim()].filter(Boolean).join(' ');
}
