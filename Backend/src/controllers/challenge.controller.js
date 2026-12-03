import { getWeeklyChallenges, weekMeta } from "../services/gamification/challengeService.js";
import { asyncHandler, ok } from "../utils/ApiError.js";

export const getChallenges = asyncHandler(async (req, res) => {
  const [challenges, meta] = await Promise.all([
    getWeeklyChallenges(req.user),
    Promise.resolve(weekMeta()),
  ]);
  ok(res, { ...meta, challenges });
});
