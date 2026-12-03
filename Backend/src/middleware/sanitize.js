/**
 * Rejects MongoDB operator injection before it reaches any query.
 *
 * A body like {"email": {"$ne": null}} would otherwise flow into
 * User.findOne({ email }) and match the first account. Controllers already
 * guard the sensitive paths, but one global check is the dependable version:
 * any key that starts with "$" or contains "." anywhere in the JSON body or
 * the URL params is refused with a plain 400.
 */
const bad = (v, depth = 0) => {
  if (depth > 20) return true; // absurdly nested payload
  if (Array.isArray(v)) return v.some((x) => bad(x, depth + 1));
  if (v && typeof v === "object") {
    return Object.keys(v).some((k) => k.startsWith("$") || k.includes(".") || k === "__proto__" || k === "constructor")
      || Object.values(v).some((x) => bad(x, depth + 1));
  }
  return false;
};

export const rejectOperatorInjection = (req, res, next) => {
  // engine <-> backend machine traffic (shared-secret protected) carries
  // opaque model state whose keys may legitimately contain dots
  if (req.path.startsWith("/api/v1/engine/")) return next();
  if (bad(req.body) || bad(req.params) || bad(req.query)) {
    return res.status(400).json({ success: false, message: "Invalid input" });
  }
  return next();
};

export const _isUnsafeForTests = bad;
