// Verbatim-overlap check (spec §8.2): AI text that is shown to the other
// partner must not repeat a private entry word for word (8 or more words in a row).

export const OVERLAP_WORDS = 8;

function words(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFC")
    .split(/[\s\p{P}\p{S}]+/u)
    .filter(Boolean);
}

function runs(text: string, n: number): Set<string> {
  const w = words(text);
  const out = new Set<string>();
  for (let i = 0; i + n <= w.length; i++) out.add(w.slice(i, i + n).join(" "));
  return out;
}

/** True if any output shares a run of `n` consecutive words with any private text. */
export function overlapsPrivate(outputs: string[], privates: string[], n = OVERLAP_WORDS): boolean {
  const seen = new Set<string>();
  for (const p of privates) for (const r of runs(p, n)) seen.add(r);
  if (!seen.size) return false;
  return outputs.some((o) => [...runs(o, n)].some((r) => seen.has(r)));
}
