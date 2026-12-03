import User from "../models/User.js";
import { rememberDevice } from "../services/verification/deviceTrust.js";
import FriendGroup from "../models/FriendGroup.js";
import { signToken } from "../middleware/auth.js";
import { asyncHandler, badRequest, unauthorized, forbidden, ok, created } from "../utils/ApiError.js";
import { generateInviteCode } from "../utils/inviteCode.js";
import { generateToken, hashToken, TOKEN_EXPIRY_MS } from "../utils/tokens.js";
import { isAdminUser } from "../config/admin.js";
import { validatePassword } from "../utils/passwordPolicy.js";
import { sendVerificationEmail, sendPasswordResetEmail, sendAlreadyRegisteredEmail } from "../services/email.service.js";
import { warmEngine } from "../services/insights/recommendationBridge.js";
import { recordWelcome } from "../services/timeBanking/creditLedgerService.js";
import { STATE_CUISINE } from "../data/indianDishes.js";
import bcrypt from "bcryptjs";
import { isSuspended, reliabilityOf } from "../utils/reputation.js";
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password-cc", 10);

const VALID_REGIONS = new Set(Object.keys(STATE_CUISINE));
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;
/** Emails: strings only, trimmed, lower-case (non-strings used to cause a 500). */
const cleanEmail = (v) => (typeof v === "string" ? v.trim().toLowerCase().slice(0, 254) : "");
// Names are shown to the whole circle: no markup, no invisible or
// direction-flipping characters (QA 29 Nov: a zero-width "name" and an RTL
// override were accepted), and at least one real letter.
const INVISIBLE = /[\u0000-\u001F\u007F-\u009F\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u206F\uFEFF]/g;
const cleanName = (v) => {
  if (typeof v !== "string") return "";
  const n = v.normalize("NFC").replace(INVISIBLE, "").replace(/[<>{}$]/g, "").replace(/\s+/g, " ").trim().slice(0, 50);
  return /\p{L}/u.test(n) ? n : "";
};

const FRONTEND_URL = (process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/$/, "");

const publicUser = (u) => ({
  id: u._id,
  firstName: u.firstName,
  lastName: u.lastName,
  name: `${u.firstName} ${u.lastName}`,
  email: u.email,
  credits: u.credits,
  points: u.points,
  badges: u.badges,
  region: u.region,
  ownsEV: Boolean(u.ownsEV),
  groups: u.groups,
  isVerified: u.isVerified,
  isAdmin: isAdminUser(u),
  suspended: isSuspended(u),
  suspendedUntil: isSuspended(u) ? u.suspended?.until || null : null,
  reliability: reliabilityOf(u),
  verifiedExchanges: u.verifiedExchanges || 0,
  heldCredits: u.heldCredits || 0,
  createdAt: u.createdAt,
  avatarUrl: u.avatarUrl,
});

export const register = asyncHandler(async (req, res) => {
  const { region } = req.body;
  const firstName = cleanName(req.body.firstName);
  const lastName = cleanName(req.body.lastName);
  const email = cleanEmail(req.body.email);
  const password = typeof req.body.password === "string" ? req.body.password : "";

  if (!firstName || !lastName || !email || !password)
    throw badRequest("All fields are required");
  if (!EMAIL_RE.test(email)) throw badRequest("Please enter a valid email address");
  const pw = validatePassword(password);
  if (!pw.valid) throw badRequest(pw.message);
  if (region !== undefined && !VALID_REGIONS.has(region)) throw badRequest("Pick your state from the list");

  const { raw, hash } = generateToken();
  const exists = await User.findOne({ email }).select("+password");
  if (exists?.isVerified) {
    // Same answer as a new sign-up, so the form can't be used to find out who
    // has an account. The real owner gets an email saying what to do instead.
    try { await sendAlreadyRegisteredEmail({ to: email, name: exists.firstName, loginUrl: `${FRONTEND_URL}/login`, resetUrl: `${FRONTEND_URL}/forgot-password` }); }
    catch (err) { console.error(`[auth] 'already registered' email failed for ${email}:`, err.message); }
    return created(res, { requiresVerification: true, emailSent: true, email }, "Check your email to continue");
  }

  let user;
  if (exists) {
    // An unverified sign-up owns nothing yet. Whoever registers again with
    // this address takes it over, and only the person who can open the
    // inbox can finish it - so nobody can "reserve" someone else's email
    // with their own password before the real owner signs up.
    // QA 29 Nov: whoever signed up LAST used to set the password, and the
    // real owner's click on the newest email then confirmed the other
    // person's password. Now a contested address trusts nobody's password:
    // the link asks the inbox owner to choose one before the account opens.
    // The same person trying again (same password: the email didn't arrive)
    // just gets a fresh link. A DIFFERENT password means two people claim the
    // address: neither password is trusted and the link makes the inbox owner
    // choose one (the old password stops working at that moment).
    const samePerson = await exists.comparePassword(password).catch(() => false);
    Object.assign(exists, {
      firstName, lastName, region: region || exists.region,
      ...(samePerson ? {} : { mustChoosePassword: true }),
      verificationTokenHash: hash, verificationTokenExpiresAt: new Date(Date.now() + TOKEN_EXPIRY_MS.verification),
    });
    exists.tokenVersion = (exists.tokenVersion || 0) + 1;
    await exists.save();
    user = exists;
  } else {
    user = await User.create({
      firstName,
      lastName,
      email,
      password,
      region: region || "IN-PB",
      isVerified: false,
      verificationTokenHash: hash,
      verificationTokenExpiresAt: new Date(Date.now() + TOKEN_EXPIRY_MS.verification),
    });
  }

  // Every new user becomes the owner of their own real friend group with a
  // unique, randomly generated invite code - no shared/seeded group. They
  // invite real friends into it via the code (see /group/join). The group
  // starts in FORMING status (leaderboards hidden) until it reaches 5 members.
  let group = exists ? await FriendGroup.findOne({ owner: user._id }) : null;
  if (group) {
    if (group.members.length <= 1) { group.name = `${firstName}'s Circle`; await group.save(); }
  } else {
    let inviteCode;
    let clash;
    do {
      inviteCode = generateInviteCode();
      clash = await FriendGroup.findOne({ inviteCode });
    } while (clash);

    group = await FriendGroup.create({
      name: `${firstName}'s Circle`,
      description: "",
      inviteCode,
      owner: user._id,
      members: [user._id],
    });
    group.refreshStatus();
    await group.save();

    user.groups = [group._id];
    user.primaryGroup = group._id;
    await user.save();
    await recordWelcome(user).catch(() => {}); // first line of the credit statement
  }

  const verificationUrl = `${FRONTEND_URL}/verify-email?token=${raw}`;
  // Email delivery must NEVER fail registration. The account and its
  // verification token already exist in the database at this point - if
  // Resend is misconfigured, rate limited, or down, the user can still
  // verify via "resend verification", and the link is logged server-side.
  // Previously a throw here left the account created but returned an error
  // to the user, which is the worst of both outcomes.
  let emailSent = true;
  try {
    const result = await sendVerificationEmail({ to: user.email, name: firstName, verificationUrl });
    emailSent = result?.sent !== false;
  } catch (err) {
    emailSent = false;
    console.error(`[auth] Verification email failed for ${user.email}:`, err.message);
    console.error(`[auth] Verification link (deliver manually if needed): ${verificationUrl}`);
  }

  // No JWT issued yet - the account must be verified before signing in.
  created(
    res,
    {
      requiresVerification: true,
      emailSent,
      email: user.email,
      group: { name: group.name, inviteCode: group.inviteCode },
    },
    "Account created - check your email to verify"
  );
});

export const verifyEmail = asyncHandler(async (req, res) => {
  const { token } = req.body;
  if (typeof token !== "string" || !token) throw badRequest("Verification token is required");

  const hash = hashToken(token);
  const user = await User.findOne({ verificationTokenHash: hash }).select(
    "+verificationTokenHash +verificationTokenExpiresAt +mustChoosePassword"
  );

  if (!user) throw badRequest("Invalid or already-used verification link");
  if (user.verificationTokenExpiresAt < new Date())
    throw badRequest("This verification link has expired - request a new one");
  // Link opened again (second tab, refresh, mail app preview): say so plainly.
  // No new session is issued for a reused link - the person just signs in.
  if (user.isVerified) return ok(res, { alreadyVerified: true }, "Your email is already verified - please sign in");

  // The hash stays until it expires so a second click is recognised above;
  // it can never verify or sign in anyone again.
  user.isVerified = true;
  if (user.mustChoosePassword) {
    // This address was signed up for more than once before it was confirmed:
    // only the person who opened the inbox chooses the password.
    const reset = generateToken();
    user.mustChoosePassword = false;
    user.password = generateToken().raw + "Aa1!"; // neither claimed password survives
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    user.resetTokenHash = reset.hash;
    user.resetTokenExpiresAt = new Date(Date.now() + TOKEN_EXPIRY_MS.passwordReset);
    await user.save();
    return ok(res, { choosePassword: true, resetToken: reset.raw }, "Email verified - choose your password to finish");
  }
  await user.save();

  ok(res, { token: signToken(user._id, user.tokenVersion), user: publicUser(user) }, "Email verified");
});

export const resendVerification = asyncHandler(async (req, res) => {
  const email = cleanEmail(req.body.email);
  if (!email) throw badRequest("Email is required");

  const user = await User.findOne({ email });
  // Always return success even if the account doesn't exist or is already
  // verified, so this endpoint can't be used to enumerate registered emails.
  if (!user || user.isVerified) {
    return ok(res, null, "If that account needs verification, a new email has been sent");
  }

  const { raw, hash } = generateToken();
  user.verificationTokenHash = hash;
  user.verificationTokenExpiresAt = new Date(Date.now() + TOKEN_EXPIRY_MS.verification);
  await user.save();

  const verificationUrl = `${FRONTEND_URL}/verify-email?token=${raw}`;
  try {
    await sendVerificationEmail({ to: user.email, name: user.firstName, verificationUrl });
  } catch (err) {
    console.error(`[auth] Resend failed for ${user.email}:`, err.message);
    console.error(`[auth] Verification link: ${verificationUrl}`);
  }

  ok(res, null, "If that account needs verification, a new email has been sent");
});

export const login = asyncHandler(async (req, res) => {
  warmEngine(); // a sleeping free-tier engine starts waking while the user signs in
  const { email, password } = req.body;
  if (typeof email !== "string" || typeof password !== "string" || !email || !password)
    throw badRequest("Email and password are required");

  const user = await User.findOne({ email: email.trim().toLowerCase() }).select("+password");
  if (!user) {
    // Same work as a real check, so response time doesn't reveal which emails exist
    await bcrypt.compare(password, DUMMY_HASH);
    throw unauthorized("Invalid email or password");
  }

  const match = await user.comparePassword(password);
  if (!match) throw unauthorized("Invalid email or password");

  if (!user.isVerified) {
    const err = forbidden("Please verify your email before signing in");
    err.code = "EMAIL_NOT_VERIFIED";
    throw err;
  }

  await rememberDevice(user._id, req.deviceHash).catch(() => {});
  ok(res, { token: signToken(user._id, user.tokenVersion), user: publicUser(user) }, "Signed in");
});

export const forgotPassword = asyncHandler(async (req, res) => {
  const email = cleanEmail(req.body.email);
  if (!email) throw badRequest("Email is required");

  const user = await User.findOne({ email });
  // Always return the same generic success message, whether or not the
  // account exists, so this endpoint can't be used to enumerate emails.
  if (!user) {
    return ok(res, null, "If an account exists for that email, a reset link has been sent");
  }

  const { raw, hash } = generateToken();
  user.resetTokenHash = hash;
  user.resetTokenExpiresAt = new Date(Date.now() + TOKEN_EXPIRY_MS.passwordReset);
  await user.save();

  const resetUrl = `${FRONTEND_URL}/reset-password?token=${raw}`;
  try {
    await sendPasswordResetEmail({ to: user.email, name: user.firstName, resetUrl });
  } catch (err) {
    console.error(`[auth] Reset email failed for ${user.email}:`, err.message);
    console.error(`[auth] Reset link: ${resetUrl}`);
  }

  ok(res, null, "If an account exists for that email, a reset link has been sent");
});

export const resetPassword = asyncHandler(async (req, res) => {
  const { token, password } = req.body;
  if (typeof token !== "string" || typeof password !== "string" || !token || !password) throw badRequest("Token and new password are required");
  const pw = validatePassword(password);
  if (!pw.valid) throw badRequest(pw.message);

  const hash = hashToken(token);
  const user = await User.findOne({ resetTokenHash: hash }).select(
    "+resetTokenHash +resetTokenExpiresAt"
  );

  if (!user) throw badRequest("Invalid or already-used reset link");
  if (user.resetTokenExpiresAt < new Date())
    throw badRequest("This reset link has expired - request a new one");

  user.password = password; // pre-save hook re-hashes
  user.resetTokenHash = undefined;
  user.resetTokenExpiresAt = undefined;
  // A new password ends every existing session (a stolen token dies here)
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  await user.save();

  ok(res, null, "Password updated - sign in with your new password");
});

export const me = asyncHandler(async (req, res) => {
  warmEngine();
  ok(res, { user: publicUser(req.user) });
});

export const updateProfile = asyncHandler(async (req, res) => {
  const { region, ownsEV } = req.body;
  if (region !== undefined && !VALID_REGIONS.has(region)) throw badRequest("Pick your state from the list");
  if (region !== undefined) req.user.region = region;
  if (ownsEV !== undefined) req.user.ownsEV = Boolean(ownsEV);
  await req.user.save();
  ok(res, { user: publicUser(req.user) }, "Profile updated");
});


/** "Sign out of all devices": every token issued so far stops working. */
export const logoutAll = asyncHandler(async (req, res) => {
  await User.updateOne({ _id: req.user._id }, { $inc: { tokenVersion: 1 } });
  ok(res, null, "Signed out on all devices");
});
