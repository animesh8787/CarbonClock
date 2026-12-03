/**
 * Password policy — enforced on the SERVER (authoritative) and mirrored in the
 * frontend for live feedback. The rules deliberately match the NIST-informed
 * baseline most consumer products use: length is the dominant factor, plus
 * character-class variety to resist trivial dictionary guesses.
 */
export const PASSWORD_RULES = [
  { id: "length", label: "At least 8 characters", test: (p) => p.length >= 8 },
  { id: "upper", label: "One uppercase letter (A–Z)", test: (p) => /[A-Z]/.test(p) },
  { id: "lower", label: "One lowercase letter (a–z)", test: (p) => /[a-z]/.test(p) },
  { id: "number", label: "One number (0–9)", test: (p) => /[0-9]/.test(p) },
  { id: "symbol", label: "One special character (!@#$…)", test: (p) => /[^A-Za-z0-9]/.test(p) },
];

/** A handful of passwords that pass the character rules but are still terrible. */
const COMMON = new Set([
  "password1!", "password123!", "qwerty123!", "admin123!", "welcome1!",
  "abcd1234!", "passw0rd!", "letmein1!", "iloveyou1!", "carbonclock1!",
]);

/** Returns { valid, failed: [ruleId], message } — safe to use anywhere. */
export const validatePassword = (password = "") => {
  const failed = PASSWORD_RULES.filter((r) => !r.test(password)).map((r) => r.id);

  if (failed.length === 0 && COMMON.has(password.toLowerCase())) {
    return {
      valid: false,
      failed: ["common"],
      message: "That password is too common — please choose something less predictable.",
    };
  }

  if (failed.length === 0) return { valid: true, failed: [], message: null };

  const labels = PASSWORD_RULES.filter((r) => failed.includes(r.id)).map((r) =>
    r.label.toLowerCase()
  );
  return {
    valid: false,
    failed,
    message: `Password needs: ${labels.join(", ")}.`,
  };
};

/** 0–4 strength score, for the frontend meter only (never a security control). */
export const passwordStrength = (password = "") => {
  if (!password) return 0;
  const passed = PASSWORD_RULES.filter((r) => r.test(password)).length;
  let score = Math.max(0, passed - 1); // 5 rules -> 0..4
  if (password.length >= 14) score = Math.min(4, score + 1);
  return Math.min(4, score);
};
