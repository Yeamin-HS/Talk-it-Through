// Three-way merge for the shared plan (screen 15). Pure, no "@/" imports, so the
// browser, the server and tests can all use it.
//
// Both partners edit the same text. Between two saves each of them usually changes one
// spot (the save runs half a second after typing stops), so each side's change is taken
// as one region: the part between the longest common prefix and suffix with the base.
// If the two regions don't overlap, both changes are applied. If they overlap (both
// changed the same words), it's a real clash and the caller decides (null).

/** One side's change against the base: base[start, end) was replaced by `text`. */
export interface Change {
  start: number;
  end: number;
  text: string;
}

export function changeOf(base: string, next: string): Change {
  const max = Math.min(base.length, next.length);
  let pre = 0;
  while (pre < max && base[pre] === next[pre]) pre++;
  let suf = 0;
  while (suf < max - pre && base[base.length - 1 - suf] === next[next.length - 1 - suf]) suf++;
  return { start: pre, end: base.length - suf, text: next.slice(pre, next.length - suf) };
}

/** Merges `mine` and `theirs`, both edited from `base`. null = the edits overlap. */
export function merge3(base: string, mine: string, theirs: string): string | null {
  if (mine === theirs || theirs === base) return mine;
  if (mine === base) return theirs;
  const a = changeOf(base, mine);
  const b = changeOf(base, theirs);
  // Both only added text at the same spot (e.g. both wrote a new last line):
  // theirs (saved first) goes first, then mine.
  if (a.start === a.end && b.start === b.end && a.start === b.start) {
    return base.slice(0, a.start) + b.text + a.text + base.slice(a.start);
  }
  const [first, second] = a.start < b.start || (a.start === b.start && a.start === a.end) ? [a, b] : [b, a];
  if (first.end > second.start) return null; // both changed the same words: a real clash
  return base.slice(0, first.start) + first.text + base.slice(first.end, second.start) + second.text + base.slice(second.end);
}

/** Where my caret (a position in `mine`) ends up after merging in `theirs`. */
export function shiftCaret(base: string, mine: string, theirs: string, caret: number): number {
  const a = changeOf(base, mine);
  const b = changeOf(base, theirs);
  // My caret in base positions: my own change before it moves it.
  const grew = a.text.length - (a.end - a.start);
  const inBase = caret <= a.start ? caret : Math.max(a.start, caret - grew);
  const delta = b.text.length - (b.end - b.start);
  // Their change before my caret (or their insertion right at it) pushes it along.
  return b.start < inBase || (b.start === inBase && b.start === b.end) ? caret + delta : caret;
}
