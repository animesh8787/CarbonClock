/**
 * TEMPLATE - NOT CONNECTED. Recommended before a long-running deployment.
 *
 * Avatars are saved on the server's disk (uploads/profile). Free hosts wipe the
 * disk on every redeploy, so photos disappear. Cloudinary or S3 fixes that.
 *
 * To enable (Cloudinary example): set CLOUDINARY_URL, `npm i cloudinary`,
 * upload req.file.path in controllers/profile.controller.js, save the returned
 * secure_url as avatarUrl, then delete the local file. Keep the existing
 * magic-byte check in middleware/upload.js - it runs before any upload.
 */
export const uploadAvatarToCloud = async (/* localPath, userId */) => null;
