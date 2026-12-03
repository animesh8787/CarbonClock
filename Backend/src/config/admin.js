/**
 * Admins are the accounts whose email appears in ADMIN_EMAILS (comma
 * separated). No role field to migrate and no way to self-promote through the
 * API - changing who is an admin means changing server configuration.
 */
const adminEmails = () =>
  (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

export const isAdminUser = (user) =>
  Boolean(user?.email) && Boolean(user?.isVerified) && adminEmails().includes(String(user.email).toLowerCase());
