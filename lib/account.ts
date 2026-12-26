// Name and password rules (spec §6.1.9–§6.1.11), shared by the forms and the API routes.
// No "@/" or server imports: the browser loads this file too.
export const NAME_MAX = 30;
export const PASSWORD_MAX = 72; // bcrypt reads at most 72 bytes

export const USERNAME_RE = /^c\d{1,3}-?[ab]$/; // c1a, or c81-a for older accounts

/** Tidies a typed name. Null if empty, too long, or not a plain name. The name goes into
 *  the AI prompts, so only letters, marks, digits, spaces and . ' - are allowed. People also
 *  log in with it, so it can't look like a username. */
export function cleanName(raw: string): string | null {
  const name = raw.normalize("NFC").replace(/’/g, "'").trim().replace(/ +/g, " ");
  if (!name || [...name].length > NAME_MAX || USERNAME_RE.test(name.toLowerCase())) return null;
  return /^[\p{L}\p{M}\p{N}\u200c\u200d .'-]+$/u.test(name) && /\p{L}/u.test(name) ? name : null;
}

/** Any password the person likes (team decision: no strength rules). The only limit is
 *  length, because bcrypt would silently ignore everything past 72 bytes. */
export function passwordOk(password: string): boolean {
  return password.length > 0 && new TextEncoder().encode(password).length <= PASSWORD_MAX;
}
