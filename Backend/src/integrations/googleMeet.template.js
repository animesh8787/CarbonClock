/**
 * TEMPLATE - NOT CONNECTED. Optional; integrate from your side.
 *
 * Online sessions already get a private Jitsi room with no API at all
 * (integrations/meeting.js). Use this only if your college wants Google Meet.
 *
 * Google Meet links are created through the Google Calendar API
 * (conferenceData.createRequest) and need:
 *  - a Google Cloud project with the Calendar API enabled,
 *  - a service account with domain-wide delegation (Google Workspace), or
 *    OAuth consent for a host account,
 *  - GOOGLE_SERVICE_ACCOUNT_JSON and GOOGLE_MEET_HOST_EMAIL set.
 *
 * Then replace meetingUrlFor() in integrations/meeting.js with a call to
 * createMeetLink(), keeping the Jitsi URL as the fallback if Google fails.
 */
export const createMeetLink = async (/* { summary, start, end } */) => {
  if (!process.env.GOOGLE_SERVICE_ACCOUNT_JSON) return null; // keep using Jitsi
  // 1. Get an access token for the service account (googleapis / google-auth-library).
  // 2. POST https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1
  //    with { summary, start, end, conferenceData: { createRequest: { requestId, conferenceSolutionKey: { type: "hangoutsMeet" } } } }
  // 3. Return event.hangoutLink
  return null;
};
