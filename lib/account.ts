// First-login setup rules (spec §6.1.9), shared by the form and the API route.
// No "@/" or server imports: the browser loads this file too.
export const NAME_MAX = 30;
export const PASSWORD_MAX = 72; // bcrypt reads at most 72 bytes

/** Tidies a typed name. Null if empty, too long, or not a plain name. The name goes into
 *  the AI prompts, so only letters, marks, digits, spaces and . ' - are allowed. */
export function cleanName(raw: string): string | null {
  const name = raw.normalize("NFC").replace(/’/g, "'").trim().replace(/ +/g, " ");
  if (!name || [...name].length > NAME_MAX) return null;
  return /^[\p{L}\p{M}\p{N}\u200c\u200d .'-]+$/u.test(name) && /\p{L}/u.test(name) ? name : null;
}

/** Any password the person likes (team decision: no strength rules). The only limit is
 *  length, because bcrypt would silently ignore everything past 72 bytes. */
export function passwordOk(password: string): boolean {
  return password.length > 0 && new TextEncoder().encode(password).length <= PASSWORD_MAX;
}
