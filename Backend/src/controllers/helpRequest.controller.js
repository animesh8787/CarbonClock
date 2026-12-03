import { asyncHandler, ok, created } from "../utils/ApiError.js";
import * as help from "../services/timeBanking/helpRequestService.js";
import { withKeyLock } from "../utils/keyedLock.js";

export const list = asyncHandler(async (req, res) => ok(res, await help.listHelpRequests({ user: req.user })));
// one post at a time per person, so "at most 3 open posts" can't be raced
export const create = asyncHandler(async (req, res) => withKeyLock(`help:${req.user._id}`, async () =>
  created(res, await help.createHelpRequest({ user: req.user, body: req.body || {} }), "Posted - your circle can see it now")));
export const accept = asyncHandler(async (req, res) => {
  const r = await help.acceptHelpRequest({ user: req.user, id: req.params.id });
  ok(res, r, "It's yours - it's now in My exchanges, with their credits reserved for you");
});
export const cancel = asyncHandler(async (req, res) => ok(res, await help.cancelHelpRequest({ user: req.user, id: req.params.id, reason: req.body?.reason }), "Request closed"));
