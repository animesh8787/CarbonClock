import { getRecommendations, sendRecommendationFeedback, safeRuleInsights } from "../services/insights/recommendationBridge.js";
import { asyncHandler, ok } from "../utils/ApiError.js";

/** Suggestions must never be an error screen: any failure degrades to rule tips. */
export const getInsights = asyncHandler(async (req, res) => {
  let result;
  try {
    result = await getRecommendations(req.user);
  } catch (err) {
    console.error("[insights] degraded to rule tips:", err.message);
    result = { source: "rule_based_fallback", engineOnline: false, insights: await safeRuleInsights(req.user._id) };
  }
  ok(res, result);
});

export const submitFeedback = asyncHandler(async (req, res) => {
  const { recommendationId, eventType } = req.body;
  const result = await sendRecommendationFeedback(req.user, recommendationId, eventType);
  ok(res, result, result.queued
    ? "Saved — the AI will learn from it as soon as it reconnects"
    : result.stale ? "Noted — refreshing your suggestions" : result.message || "Feedback recorded");
});
