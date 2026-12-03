import crypto from "crypto";

// Same alphabet as the ride-verification codes: no ambiguous chars (0/O, 1/I).
// 32^6 = ~1.07 billion codes; crypto randomness + a per-account join rate
// limit make guessing someone's circle code impractical.
const CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export const generateInviteCode = (length = 6) => {
  const bytes = crypto.randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) out += CHARS[bytes[i] % CHARS.length];
  return out;
};
