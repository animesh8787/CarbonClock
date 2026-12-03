/**
 * Boot-time environment validation.
 *
 * Without this, a missing JWT_SECRET doesn't crash - it makes every token
 * signature silently unverifiable, and a missing MONGO_URI fails deep inside
 * Mongoose with an opaque message. Failing loudly at startup with a readable
 * list is far better than debugging it live in front of a panel.
 */
const REQUIRED = [
  { key: "MONGO_URI", hint: "MongoDB Atlas connection string (see Backend/.env.example)" },
  { key: "JWT_SECRET", hint: "any long random string - run: node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\"" },
];

const RECOMMENDED = [
  { key: "ENGINE_SHARED_SECRET", hint: "must match engine/.env exactly, or the AI engine falls back to local factors" },
  { key: "FRONTEND_URL", hint: "used to build verification and password-reset links" },
];

export const validateEnv = () => {
  const missing = REQUIRED.filter(({ key }) => !process.env[key] || !String(process.env[key]).trim());

  if (missing.length) {
    console.error("\n  Cannot start - required environment variables are missing:\n");
    missing.forEach(({ key, hint }) => console.error(`   • ${key}  —  ${hint}`));
    console.error("\n  Copy Backend/.env.example to Backend/.env and fill these in.\n");
    process.exit(1);
  }

  if (process.env.NODE_ENV === "production") {
    const prodRequired = [
      { key: "ENGINE_SHARED_SECRET", hint: "the engine is on a public URL in production - it must be protected" },
      { key: "FRONTEND_URL", hint: "verification / reset emails would otherwise point at localhost" },
      { key: "CLIENT_URL", hint: "the browser origin allowed by CORS (your Vercel URL)" },
      { key: "BACKEND_URL", hint: "this API's public https URL - avatar links are built from it" },
    ].filter(({ key }) => !process.env[key]);
    if (prodRequired.length) {
      console.error("\n  Cannot start in production - missing:\n");
      prodRequired.forEach(({ key, hint }) => console.error(`   • ${key}  —  ${hint}`));
      process.exit(1);
    }
    if (process.env.JWT_SECRET && process.env.JWT_SECRET.length < 32) {
      console.error("  JWT_SECRET must be at least 32 characters in production.");
      process.exit(1);
    }
  }

  if (process.env.JWT_SECRET && process.env.JWT_SECRET.length < 16) {
    console.warn(
      "  [env] JWT_SECRET is shorter than 16 characters. Use a long random string in production."
    );
  }

  RECOMMENDED.forEach(({ key, hint }) => {
    if (!process.env[key]) console.warn(`  [env] ${key} is not set — ${hint}`);
  });
};
