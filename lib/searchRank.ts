export function rankSearchMatches<T>(
  items: T[],
  rawQuery: string,
  getFields: (item: T) => Array<string | null | undefined>,
  limit?: number
): T[] {
  const query = rawQuery.trim().toLowerCase();
  if (!query) {
    return typeof limit === 'number' ? items.slice(0, limit) : items;
  }

  const words = query.split(/\s+/).filter(Boolean);

  const matched = items.filter((item) => {
    const fields = getFields(item).map((f) => String(f || '').toLowerCase());
    return words.every((w) => fields.some((f) => f.includes(w)));
  });

  matched.sort((a, b) => {
    const aFields = getFields(a).map((f) => String(f || '').toLowerCase());
    const bFields = getFields(b).map((f) => String(f || '').toLowerCase());

    const aExact = aFields.some((f) => f === query);
    const bExact = bFields.some((f) => f === query);
    if (aExact && !bExact) return -1;
    if (!aExact && bExact) return 1;

    const aStarts = aFields.some((f) => f.startsWith(query));
    const bStarts = bFields.some((f) => f.startsWith(query));
    if (aStarts && !bStarts) return -1;
    if (!aStarts && bStarts) return 1;

    return (aFields[0] || '').localeCompare(bFields[0] || '');
  });

  return typeof limit === 'number' ? matched.slice(0, limit) : matched;
}
