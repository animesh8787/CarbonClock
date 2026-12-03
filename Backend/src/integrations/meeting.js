import crypto from "crypto";

/**
 * Online sessions (tutoring_remote, digital_help): a private meeting room is
 * created when the provider accepts. The board suggested "meet link generated
 * on our system" - this does it with NO external API: a Jitsi room name is just
 * an unguessable URL. Both people still read out the rotating start/end codes
 * on the call, so the link is convenience, not proof.
 *
 * MEETING_BASE_URL lets you point at a self-hosted Jitsi or 8x8 JaaS. Google
 * Meet needs OAuth and is only a template (integrations/googleMeet.template.js).
 * Note: on the free public meet.jit.si the first person to join signs in once
 * (Google/GitHub) to open the room.
 */
export const ONLINE_CATEGORIES = new Set(["tutoring_remote", "digital_help"]);

export const meetingUrlFor = (txnId) => {
  const base = (process.env.MEETING_BASE_URL || "https://meet.jit.si").replace(/\/$/, "");
  const room = `CarbonClock-${String(txnId).slice(-6)}-${crypto.randomBytes(9).toString("base64url")}`;
  return `${base}/${room}`;
};
