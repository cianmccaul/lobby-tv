/**
 * Rooms: one per visitor, so demos never collide. A room is a random id (in the TV's QR and the remote's address)
 * and a short code to type instead. No accounts. Rooms expire after 2 hours with nobody using the remote or the
 * admin page. Pure parts here, unit-tested (tests/rooms.test.ts); storage in lib/rooms.ts.
 */
export const ROOM_TTL_S = 2 * 60 * 60;
export const ID_ALPHABET = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const ID_LENGTH = 20;
export const ROOM_ID = /^[a-km-zA-HJ-NP-Z2-9]{20}$/;
/** No 0/O, 1/I/L: easy to read off a TV across the room. */
export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const CODE_LENGTH = 6;
export const CODE = /^[A-HJKMNP-Z2-9]{6}$/;

type Rand = (n: number) => Uint8Array;
const cryptoRand: Rand = (n) => crypto.getRandomValues(new Uint8Array(n));

/** Uniform picks from the alphabet (rejection sampling, no modulo bias). */
function pick(alphabet: string, length: number, rand: Rand): string {
  const limit = 256 - (256 % alphabet.length);
  let out = "";
  while (out.length < length) {
    for (const b of rand(length * 2)) {
      if (b < limit && out.length < length) out += alphabet[b % alphabet.length];
    }
  }
  return out;
}

export const newRoomId = (rand: Rand = cryptoRand) => pick(ID_ALPHABET, ID_LENGTH, rand);
export const newCode = (rand: Rand = cryptoRand) => pick(CODE_ALPHABET, CODE_LENGTH, rand);
export const isRoomId = (v: unknown): v is string => typeof v === "string" && ROOM_ID.test(v);

/** What someone typed ("k7p-4qx", "K7P 4QX") as a code, or null. */
export function normaliseCode(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const c = input.toUpperCase().replace(/[\s\-–·.]/g, "");
  return CODE.test(c) ? c : null;
}
/** "K7P 4QX": easier to read out. */
export const formatCode = (code: string) => `${code.slice(0, 3)} ${code.slice(3)}`;

/** Is a room past its idle time? (Redis expires keys by itself; this is the same rule for rooms kept in the browser.) */
export const roomExpired = (lastActive: number, now: number) => now - lastActive >= ROOM_TTL_S * 1000;
