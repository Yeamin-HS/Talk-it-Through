// Password helpers shared by the app (lib/auth.ts) and scripts/seed-couples.ts.
// Keep this file free of "@/" imports so plain Node can load it.
import bcrypt from "bcryptjs";
import { randomInt } from "node:crypto";

export const BCRYPT_COST = 12;

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_COST);
}

export function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

// Readable random passwords such as "tulip-4827-river" (spec §6.3).
// 64 words x 9000 numbers x 64 words is about 25 bits, plus the 5-try lockout.
const WORDS = [
  "amber", "apple", "basil", "beach", "berry", "bloom", "breeze", "brook",
  "cedar", "cloud", "clover", "coral", "cotton", "daisy", "delta", "dune",
  "ember", "fern", "field", "flame", "forest", "garden", "ginger", "harbor",
  "hazel", "honey", "island", "jasmine", "lagoon", "lake", "lantern", "lemon",
  "lily", "lotus", "maple", "meadow", "mango", "moon", "moss", "olive",
  "orchid", "pebble", "pepper", "pine", "plum", "pond", "rain", "river",
  "saffron", "sand", "shell", "sky", "spring", "star", "stone", "sun",
  "tea", "thunder", "tide", "tulip", "valley", "willow", "wind", "zinnia",
];

export function generatePassword(): string {
  const word = () => WORDS[randomInt(WORDS.length)];
  return `${word()}-${randomInt(1000, 10000)}-${word()}`;
}
