const errorHandler = (err, req, res, next) => {
  let status = err.statusCode || 500;
  let message = err.message || "Internal server error";

  if (err.name === "ValidationError") {
    status = 400;
    message = Object.values(err.errors)
      .map((e) => e.message)
      .join(", ");
  }

  if (err.code === 11000) {
    status = 409;
    const field = Object.keys(err.keyValue || {})[0] || "field";
    message = `That ${field} is already in use`;
  }

  if (err.name === "CastError") {
    status = 400;
    message = "Invalid identifier";
  }

  // Body-parser errors: say what's wrong in plain words, never echo parser internals
  if (err.type === "entity.parse.failed") { status = 400; message = "The request body is not valid JSON"; }
  if (err.type === "entity.too.large") { status = 413; message = "The request is too large"; }
  // Database briefly unreachable (deploy, network blip): a clear, retryable answer
  if (/MongoServerSelectionError|MongooseServerSelectionError|MongoNetworkError|MongoNetworkTimeoutError/.test(err.name || "") || /buffering timed out/i.test(err.message || "")) {
    status = 503; message = "CarbonClock is reconnecting to its database - please try again in a few seconds.";
    res.set("Retry-After", "5");
  }

  if (status >= 500) {
    console.error(err);
    // Never leak stack details / driver messages to users in production
    if (process.env.NODE_ENV === "production") message = "Something went wrong on our side. Please try again.";
  }

  const body = { success: false, message };
  // Only forward string application codes (e.g. "EMAIL_NOT_VERIFIED"),
  // never the numeric Mongo duplicate-key code (11000) handled above.
  if (typeof err.code === "string") body.code = err.code;

  res.status(status).json(body);
};

export default errorHandler;
