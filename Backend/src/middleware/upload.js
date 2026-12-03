import multer from "multer";
import { mkdirSync } from "fs";
import { open, unlink } from "fs/promises";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";
import { badRequest } from "../utils/ApiError.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const UPLOAD_DIR = path.join(__dirname, "../../uploads/profile");
mkdirSync(UPLOAD_DIR, { recursive: true });

const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"];
const EXT_FOR = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" };
const MAX_BYTES = 5 * 1024 * 1024; // 5MB

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    // The extension comes from the accepted type, never from the user's file
    // name - "photo.html" can't become a web page served from our domain.
    const ext = EXT_FOR[file.mimetype] || ".jpg";
    const unique = `${req.user._id}-${crypto.randomBytes(8).toString("hex")}${ext}`;
    cb(null, unique);
  },
});

const fileFilter = (req, file, cb) => {
  if (!ACCEPTED_TYPES.includes(file.mimetype)) {
    return cb(badRequest("Avatar must be a JPEG, PNG, or WEBP image"));
  }
  cb(null, true);
};

const multerAvatar = multer({
  storage,
  fileFilter,
  limits: { fileSize: MAX_BYTES, files: 1 },
}).single("avatar");

/** The declared type can be faked; the first bytes of the file can't. */
const looksLikeImage = (b) =>
  (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) ||                                   // JPEG
  (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) ||                  // PNG
  (b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP");       // WEBP

export const uploadAvatar = (req, res, next) => {
  multerAvatar(req, res, async (err) => {
    if (err) return next(err.code === "LIMIT_FILE_SIZE" ? badRequest("Avatar must be 5 MB or smaller") : err);
    if (!req.file) return next();
    try {
      const fh = await open(req.file.path, "r");
      const head = Buffer.alloc(12);
      await fh.read(head, 0, 12, 0);
      await fh.close();
      if (!looksLikeImage(head)) {
        await unlink(req.file.path).catch(() => {});
        return next(badRequest("That file isn't a real JPEG, PNG or WEBP image"));
      }
      next();
    } catch (e) {
      next(e);
    }
  });
};
