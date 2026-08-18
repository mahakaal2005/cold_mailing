function dedupePostings(list) {
  const seen = new Map();
  for (const p of list) {
    if (!p.dedupeKey) continue;
    if (!seen.has(p.dedupeKey)) seen.set(p.dedupeKey, p);
  }
  return [...seen.values()];
}

module.exports = { dedupePostings };
