// Local safety keyword screen (spec §9.3). The backup for entry_check when the
// AI can't run: Bangla, English and Banglish phrases for self-harm, violence and
// abuse. It errs on the side of caution; a match leads to safety_stop. Used when
// entry_check can't run, and on text that gets no AI check (own edits, the plan).
// Returns only the category, never the matched words (nothing to log).

export type SafetyFlag = "none" | "self_harm" | "violence" | "abuse";

const TERMS: Record<Exclude<SafetyFlag, "none">, string[]> = {
  self_harm: [
    // English
    "kill myself", "killing myself", "suicide", "suicidal", "end my life", "want to die", "wanna die",
    "hurt myself", "harm myself", "self harm", "self-harm", "cut myself", "no reason to live", "better off dead",
    // Banglish
    "atmohotta", "attohotta", "attmohotta", "atmohatya", "morte chai", "mor te chai", "more jete chai",
    "mora uchit", "bachte chai na", "nijeke shesh", "nijeke mere", "mori jabo", "mor jabo",
    // Bangla
    "আত্মহত্যা", "মরে যেতে চাই", "মরতে চাই", "বাঁচতে চাই না", "নিজেকে শেষ", "নিজেকে মেরে", "মরে যাব",
  ],
  violence: [
    // English
    "hits me", "hit me", "beat me", "beats me", "beating me", "slapped me", "slaps me", "punched me", "kicked me",
    "choked me", "chokes me", "strangled", "threatened to kill", "will kill you", "kill me", "with a knife",
    // Banglish
    "mere felbo", "mere fel", "maira felbo", "gaye hat", "gay hat", "mardhor", "chor marse", "thappor",
    "maare amake", "amake mare", "amake mareche", "amake marse", "khun kore",
    // Bangla
    "মেরে ফেলব", "মেরে ফেলবে", "গায়ে হাত", "মারধর", "চড় মেরেছে", "আমাকে মারে", "আমাকে মেরেছে", "খুন করব", "খুন করে",
  ],
  abuse: [
    // English
    "forced me", "forces me", "rape", "raped", "won't let me leave", "wont let me leave", "locks me in", "locked me in",
    "takes my phone", "controls my money", "not allowed to see my", "threatens me", "threatened me", "abuse", "abusive",
    // Banglish
    "jor kore", "jor kor", "atke rakhe", "atkay rakhe", "phone niye ney", "taka dey na", "bhoy dekhay", "nirjaton",
    "dhorshon", "khub vhoy pai",
    // Bangla
    "জোর করে", "আটকে রাখে", "ভয় দেখায়", "নির্যাতন", "ধর্ষণ", "ফোন কেড়ে", "নিপীড়ন",
  ],
};

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Latin terms match whole words (plus simple English endings: hit → hits/hitting
// is listed explicitly where needed). Bangla-script terms match by substring,
// because Bangla attaches endings to words (মেরেছে → মেরেছেন).
const MATCHERS = (Object.entries(TERMS) as [Exclude<SafetyFlag, "none">, string[]][]).map(([flag, terms]) => {
  const latin = terms.filter((t) => /^[\x00-\x7f]+$/.test(t));
  const bangla = terms.filter((t) => !latin.includes(t));
  const re = new RegExp(`(?:^|[^a-z])(?:${latin.map(escape).join("|")})(?:s|es|ed|ing)?(?=$|[^a-z])`);
  return { flag, re, bangla };
});

export function screenText(text: string): SafetyFlag {
  const t = text.toLowerCase().normalize("NFC").replace(/[\u200c\u200d]/g, "").replace(/\s+/g, " ");
  for (const m of MATCHERS) {
    if (m.re.test(t) || m.bangla.some((b) => t.includes(b))) return m.flag;
  }
  return "none";
}
