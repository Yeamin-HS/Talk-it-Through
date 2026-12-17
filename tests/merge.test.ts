// The shared plan's three-way merge (screen 15, lib/merge.ts). Pure unit test.
//   npm run test:merge
import { test } from "node:test";
import assert from "node:assert/strict";
import { merge3, shiftCaret } from "../lib/merge.ts";

const BASE = "1. Eid day 1 with Ammu.\n2. Day 2 at home.";

test("no change on one side → the other side wins", () => {
  assert.equal(merge3(BASE, BASE, "x"), "x");
  assert.equal(merge3(BASE, "x", BASE), "x");
  assert.equal(merge3(BASE, "same", "same"), "same");
});

test("edits in different places are both kept", () => {
  const mine = BASE.replace("Ammu", "Ammu and Abbu");
  const theirs = BASE.replace("at home", "with cousins");
  assert.equal(merge3(BASE, mine, theirs), "1. Eid day 1 with Ammu and Abbu.\n2. Day 2 with cousins.");
  assert.equal(merge3(BASE, theirs, mine), "1. Eid day 1 with Ammu and Abbu.\n2. Day 2 with cousins.", "either order");
});

test("both add a line at the end → theirs first, then mine", () => {
  assert.equal(merge3(BASE, `${BASE}\n3. Rest.`, `${BASE}\n3. Call Nana.`), `${BASE}\n3. Call Nana.\n3. Rest.`);
  assert.equal(merge3("", "A", "B"), "BA", "from an empty plan");
});

test("Bangla and Banglish text merge the same way", () => {
  const base = "১. ঈদের দিন আম্মুর সাথে।\n2. Din 2 basay.";
  const mine = base.replace("আম্মুর", "আম্মু আর আব্বুর");
  const theirs = base.replace("basay", "cousin der shathe");
  assert.equal(merge3(base, mine, theirs), "১. ঈদের দিন আম্মু আর আব্বুর সাথে।\n2. Din 2 cousin der shathe.");
});

test("both changing the same words is a clash (null)", () => {
  assert.equal(merge3(BASE, BASE.replace("Ammu", "Nanu"), BASE.replace("Ammu", "Khalamma")), null);
  // I add a word inside the phrase my partner replaced.
  assert.equal(merge3(BASE, BASE.replace("at home", "at Nanu's home"), BASE.replace("at home", "outside")), null);
  // Different words in the same line are not a clash.
  assert.equal(merge3(BASE, BASE.replace("Day 2", "Day two"), BASE.replace("2. Day", "2. Night")), "1. Eid day 1 with Ammu.\n2. Night two at home.");
});

test("my caret moves along when their change is before it, and stays when it's after", () => {
  const theirsBefore = BASE.replace("1. ", "1. (Fri) ");
  const mine = `${BASE}\n3. R`; // I'm typing a new last line
  assert.equal(shiftCaret(BASE, mine, theirsBefore, mine.length), mine.length + "(Fri) ".length);
  const theirsAfter = BASE.replace("at home", "at home, then a walk");
  const mineEarly = BASE.replace("Ammu", "Ammu!");
  const caret = mineEarly.indexOf("!") + 1;
  assert.equal(shiftCaret(BASE, mineEarly, theirsAfter, caret), caret);
  // Both appending: theirs goes first, so my caret (at my end) moves past their text.
  const mineEnd = `${BASE}\nA`;
  const merged = merge3(BASE, mineEnd, `${BASE}\nB`)!;
  assert.equal(shiftCaret(BASE, mineEnd, `${BASE}\nB`, mineEnd.length), merged.length);
});
