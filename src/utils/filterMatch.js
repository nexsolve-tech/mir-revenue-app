/**
 * Case-insensitive string matching & deduplication utilities for dropdown options & filters.
 */

export function normalizeKey(val) {
  return String(val ?? '').trim().toLowerCase();
}

export function eqIgnoreCase(a, b) {
  return normalizeKey(a) === normalizeKey(b);
}

/**
 * Deduplicate an array of strings case-insensitively while preserving the first occurrence's casing
 * (e.g. putting Dropdown Master options before row values ensures "Sheet" wins over "sheet").
 */
export function dedupeCaseInsensitive(items = []) {
  const seen = new Set();
  const out = [];
  items.forEach(item => {
    const clean = String(item ?? '').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(clean);
  });
  return out;
}

/**
 * Case-insensitive multi-select filter check.
 */
export function matchesFilter(filterArray = [], rawValue) {
  if (!Array.isArray(filterArray) || filterArray.length === 0) return true;
  const target = normalizeKey(rawValue);
  return filterArray.some(item => normalizeKey(item) === target);
}
