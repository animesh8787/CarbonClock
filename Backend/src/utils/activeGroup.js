/**
 * The circle a user is currently acting in (posting services, leaderboard,
 * challenges). Every new account gets a personal circle at sign-up; as soon
 * as they create or join a real circle, that becomes active - otherwise their
 * offers would be posted into a circle only they can see.
 */
const same = (a, b) => String(a) === String(b);

export const activeGroupId = (user) => {
  const groups = user?.groups || [];
  if (user?.primaryGroup && groups.some((g) => same(g, user.primaryGroup))) return user.primaryGroup;
  return groups.length ? groups[groups.length - 1] : null; // most recently joined
};

export const isMember = (user, groupId) => (user?.groups || []).some((g) => same(g, groupId));
