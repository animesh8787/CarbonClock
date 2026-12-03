import ServiceListing from "../models/ServiceListing.js";
import { getRecommendedListings } from "../services/timeBanking/matchingService.js";
import { asyncHandler, badRequest, notFound, forbidden, ok, created } from "../utils/ApiError.js";
import { SERVICE_CATEGORY_KEYS } from "../config/constants.js";
import { activeGroupId, isMember } from "../utils/activeGroup.js";
import { reliabilityOf } from "../utils/reputation.js";
import { strictNumber } from "../utils/units.js";

export const createListing = asyncHandler(async (req, res) => {
  const { title, description, category, estimatedHours } = req.body;
  // empty = 1 hour; anything typed must be a real number (0 or "abc" is a mistake, not "1")
  const hrs = estimatedHours === undefined || estimatedHours === null || estimatedHours === "" ? 1 : strictNumber(estimatedHours);
  if (!Number.isFinite(hrs)) throw badRequest("Typical duration must be a number of hours, e.g. 1 or 1.5");

  if (!title || !category) throw badRequest("Title and category are required");
  if (!SERVICE_CATEGORY_KEYS.includes(category)) throw badRequest("Unknown service category");

  // Post to the circle the user picked (must be a member), else their active circle
  const groupId = req.body.groupId && isMember(req.user, req.body.groupId) ? req.body.groupId : activeGroupId(req.user);
  if (!groupId) throw badRequest("Join a friend group before posting a service");

  const listing = await ServiceListing.create({
    title,
    description: description || "",
    category,
    provider: req.user._id,
    group: groupId,
    estimatedHours: hrs,
  });

  created(res, listing, "Service posted");
});

export const browseListings = asyncHandler(async (req, res) => {
  const { category, mine } = req.query;
  const groupIds = req.user.groups || [];

  const q = { group: { $in: groupIds }, isActive: true };
  if (category) q.category = category;
  if (mine === "true") q.provider = req.user._id;
  else q.provider = { $ne: req.user._id }; // marketplace hides your own listings

  const listings = await ServiceListing.find(q)
    .populate("provider", "firstName lastName points badges servicesProvided ratingSum ratingCount dropouts")
    .sort({ createdAt: -1 })
    .limit(100);

  // Reliability from delivered vs dropped exchanges (shown once there are 3+)
  ok(res, listings.map((l) => {
    const o = l.toObject();
    if (o.provider) { o.provider.reliability = reliabilityOf(o.provider); delete o.provider.dropouts; }
    return o;
  }));
});

export const deleteListing = asyncHandler(async (req, res) => {
  const listing = await ServiceListing.findById(req.params.id);
  if (!listing) throw notFound("Listing not found");
  if (String(listing.provider) !== String(req.user._id))
    throw forbidden("You can only remove your own listings");

  listing.isActive = false;
  await listing.save();
  ok(res, null, "Listing removed");
});

/** Smart matching - see services/timeBanking/matchingService.js for the algorithm. */
export const matchedListings = asyncHandler(async (req, res) => {
  const matches = await getRecommendedListings(req.user, { limit: 4 });
  ok(res, matches);
});
