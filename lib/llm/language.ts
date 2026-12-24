// Which language a partner wrote in, so the facilitator can answer in the same one
// (DR8). Decided here, not by the model: told only to "mirror" them, it often answered
// Bangla script in Banglish. No "@/" imports, so tests can load it with plain Node.

export type InputLanguage = "english" | "bangla" | "banglish";

// Common Bangla words in Latin letters that are not also English words.
const BANGLISH = new Set(
  `ami ami amar amake amra amader tumi tomar tomake tomra tomader apni apnar apnake oke tar tader amio
  na nai nei ki keno kivabe kibhabe kothay kokhon jokhon tokhon jodi kintu ar ebong karon jonno jonne theke
  kore kori koro korte korbo korchi korche korchho kora korle korar hoy hobe hoye hocche hoyeche hoyechilo chilo chilam ache achhe
  chai chay chao jai jabo jacche jawa jete bolo bole bolte bolchi bolche bolechi bolben bolbe bujho bujhi bujhte bujhche
  eta ota seta ekta ekhon ekhane okhane oikhane shudhu khub kharap bhalo valo onek ektu shathe sathe shob sob kichu
  mone dure age pore basay barite bari taka kotha niye diye dite dey dicchi din bochor prottek shomoy somoy je jani janina
  lage laglo lagche parchi pari paro pare parbo parina parchina rakhte rakhbo thakbe thakte thaki eka ekla`.split(/\s+/),
);

/** The main language of `text`. A mix of English and Banglish counts as Banglish. */
export function detectLanguage(text: string): InputLanguage {
  const bangla = text.match(/[\u0980-\u09FF]/g)?.length ?? 0;
  const latin = text.match(/[a-z]/gi)?.length ?? 0;
  if (bangla > latin / 2) return "bangla"; // Bangla with a few English words is still Bangla
  const words = text.toLowerCase().match(/[a-z']+/g) ?? [];
  const hits = words.filter((w) => BANGLISH.has(w)).length;
  return hits >= 2 || (hits === 1 && words.length <= 5) ? "banglish" : "english";
}
