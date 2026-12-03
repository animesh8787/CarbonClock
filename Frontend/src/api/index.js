import api from "./axiosClient";

const unwrap = (res) => res.data.data;
const newRef = () => (globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`);

/* ---- Auth ---- */
export const authApi = {
  register: (payload) => api.post("/auth/register", payload).then((r) => r.data.data),
  login: (payload) => api.post("/auth/login", payload).then((r) => r.data.data),
  me: () => api.get("/auth/me").then(unwrap),
  logoutAll: () => api.post("/auth/logout-all").then((r) => r.data),
  updateProfile: (payload) => api.patch("/auth/profile", payload).then(unwrap),
  verifyEmail: (token) => api.post("/auth/verify-email", { token }).then(unwrap),
  resendVerification: (email) => api.post("/auth/resend-verification", { email }).then((r) => r.data),
  forgotPassword: (email) => api.post("/auth/forgot-password", { email }).then((r) => r.data),
  resetPassword: (token, password) => api.post("/auth/reset-password", { token, password }).then((r) => r.data),
};

/* ---- Profile (avatar) ---- */
export const profileApi = {
  uploadAvatar: (file) => {
    const form = new FormData();
    form.append("avatar", file);
    return api.post("/profile/avatar", form, { headers: { "Content-Type": "multipart/form-data" } }).then(unwrap);
  },
  deleteAvatar: () => api.delete("/profile/avatar").then((r) => r.data),
};

/* ---- Contact ---- */
export const contactApi = {
  submit: (payload) => api.post("/contact", payload).then((r) => r.data),
};

/* ---- Config (business constants live on the server) ---- */
export const configApi = {
  get: () => api.get("/config").then(unwrap),
};

/* ---- Service listings ---- */
export const listingApi = {
  browse: (params) => api.get("/listings", { params }).then(unwrap),
  create: (payload) => api.post("/listings", payload).then(unwrap),
  remove: (id) => api.delete(`/listings/${id}`).then(unwrap),
  matches: () => api.get("/listings/matches").then(unwrap),
};

/* ---- Transactions ---- */
export const transactionApi = {
  list: (status) => api.get("/transactions", { params: { status } }).then(unwrap),
  request: (payload) => api.post("/transactions", payload).then(unwrap),
  accept: (id) => api.patch(`/transactions/${id}/accept`).then(unwrap),
  execute: (id) => api.patch(`/transactions/${id}/execute`).then(unwrap),
  confirm: (id, payload) => api.patch(`/transactions/${id}/confirm`, payload || {}),
  dispute: (id, reason) => api.patch(`/transactions/${id}/dispute`, { reason }).then(unwrap),
  cancel: (id, reason) => api.patch(`/transactions/${id}/cancel`, reason ? { reason } : {}).then(unwrap),
  extend: (id, hours) => api.patch(`/transactions/${id}/extend`, { hours }).then((r) => r.data),
  // Proof of service (rotating QR + location + GPS trip)
  issueProof: (id, phase, location) => api.post(`/transactions/${id}/proof/issue`, { phase, location }).then(unwrap),
  scanProof: (id, phase, code, location) =>
    api.post(`/transactions/${id}/proof/scan`, { phase, code, location }).then((r) => r.data),
  scanQr: (qr, location) => api.post(`/transactions/scan`, { qr, location }).then((r) => r.data),
  submitTrace: (id, points) => api.post(`/transactions/${id}/proof/trace`, { points }).then((r) => r.data),
};

/* ---- Ask for help (need-first posts with a deadline) ---- */
export const helpApi = {
  list: () => api.get("/help-requests").then(unwrap),
  create: (payload) => api.post("/help-requests", payload).then((r) => r.data),
  accept: (id) => api.post(`/help-requests/${id}/accept`).then((r) => r.data),
  cancel: (id, reason) => api.patch(`/help-requests/${id}/cancel`, { reason }).then((r) => r.data),
};

/* ---- Carbon ---- */
export const carbonApi = {
  summary: () => api.get("/carbon/summary").then(unwrap),
  compare: (params) => api.get("/carbon/compare", { params }).then(unwrap),
  history: (params) => api.get("/carbon/activities", { params }).then(unwrap),
  // Each tap carries a one-time id, so the request can be retried safely if
  // the connection drops: the server returns the first entry, never a duplicate.
  log: (payload) => api.post("/carbon/activities", { ...payload, clientRef: newRef() }, { idempotent: true }).then(unwrap),
  reverse: (id, reason) => api.patch(`/carbon/activities/${id}/reverse`, { reason }).then(unwrap),
  // Shared rides: driver opens a ride + rotating QR, co-riders scan it
  startRide: (payload) => api.post("/carbon/rides", payload).then(unwrap),
  rideCode: (id, location) => api.post(`/carbon/rides/${id}/code`, { location }).then(unwrap),
  rideStatus: (id) => api.get(`/carbon/rides/${id}`).then(unwrap),
  joinRide: (payload) => api.post("/carbon/rides/join", payload).then((r) => r.data),
};

/* ---- Gamification ---- */
export const gamificationApi = {
  leaderboards: (groupId) => api.get("/leaderboards", { params: { groupId } }).then(unwrap),
  points: () => api.get("/points").then(unwrap),
  group: () => api.get("/group").then(unwrap),
  joinGroup: (inviteCode) => api.post("/group/join", { inviteCode }).then((r) => r.data),
  setActiveGroup: (id) => api.post(`/groups/${id}/primary`).then((r) => r.data),
  listGroups: () => api.get("/groups").then(unwrap),
  createGroup: (payload) => api.post("/groups", payload).then(unwrap),
  leaveGroup: (id) => api.post(`/groups/${id}/leave`).then((r) => r.data),
};

/* ---- AI Insights ---- */
export const insightsApi = {
  /**
   * Suggestions never show an error: the last good set is kept on the device
   * and shown (labelled with its age) if the server can't be reached at all.
   */
  get: async () => {
    const KEY = "cc_insights_last";
    try {
      // one quick retry only: if the server is unreachable, the saved set shows fast
      const data = await api.get("/insights", { retry: 1 }).then(unwrap);
      try { localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), data })); } catch { /* storage full/blocked */ }
      return data;
    } catch (err) {
      let saved = null;
      try { saved = JSON.parse(localStorage.getItem(KEY) || "null"); } catch { /* ignore */ }
      if (saved?.data?.insights?.length) {
        return { ...saved.data, source: "device_cache", cachedMinutesAgo: Math.round((Date.now() - saved.at) / 60000), offline: true };
      }
      return {
        source: "device_cache", offline: true,
        insights: [
          { category: "transportation", icon: "🚌", title: "Take the bus or metro for one trip today", body: "A bus emits about half as much CO₂ per person-km as a petrol car; metro about a quarter.", stat: null },
          { category: "electricity", icon: "⚡", title: "Set the AC to 24 °C", body: "BEE's recommended default; each degree warmer saves roughly 6% of the AC's electricity.", stat: null },
          { category: "cooking_fuel", icon: "🔥", title: "Use a pressure cooker and keep lids on", body: "Cuts LPG use by around a fifth for dal and rice.", stat: null },
        ],
        error: err.message,
      };
    }
  },
  feedback: (recommendationId, eventType) =>
    api.post("/insights/feedback", { recommendationId, eventType }).then((r) => r.data),
};

/* ---- Weekly challenges ---- */
export const challengeApi = {
  get: () => api.get("/challenges").then(unwrap),
};

/* ---- In-app feedback + admin analytics (proposal Objective 5) ---- */
export const feedbackApi = {
  submit: (payload) => api.post("/feedback", payload).then((r) => r.data),
};
export const creditApi = {
  statement: () => api.get("/credits/statement").then(unwrap),
};
export const adminApi = {
  disputes: () => api.get("/admin/disputes").then(unwrap),
  resolve: (id, outcome, note) => api.post(`/admin/transactions/${id}/resolve`, { outcome, note }).then((r) => r.data),
  analytics: () => api.get("/admin/analytics").then(unwrap),
  feedback: () => api.get("/admin/feedback").then(unwrap),
  risk: () => api.get("/admin/risk").then(unwrap),
  audit: () => api.get("/admin/audit").then(unwrap),
  suspend: (id, reason, days) => api.post(`/admin/users/${id}/suspend`, { reason, ...(days ? { days } : {}) }).then((r) => r.data),
  unsuspend: (id, reason) => api.post(`/admin/users/${id}/unsuspend`, { reason }).then((r) => r.data),
};
