// Es wird eine Zeile mehr geladen als angefragt, damit hasMore ohne COUNT(*) bekannt ist.
export function toPage(rows, { limit, offset }) {
  return { items: rows.slice(0, limit), limit, offset, hasMore: rows.length > limit };
}
