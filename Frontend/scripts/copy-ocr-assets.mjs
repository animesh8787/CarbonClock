// Copies the OCR engine (Tesseract WASM + English model) into public/ocr so the
// app serves it from its own domain: works offline in the installed app, no
// third-party CDN, and the photo never leaves the phone. Runs before dev/build.
import { cpSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const out = join(process.cwd(), "public", "ocr");
mkdirSync(join(out, "lang"), { recursive: true });

const tjs = dirname(require.resolve("tesseract.js/package.json"));
const core = dirname(require.resolve("tesseract.js-core/package.json"));
const eng = dirname(require.resolve("@tesseract.js-data/eng/package.json"));

cpSync(join(tjs, "dist", "worker.min.js"), join(out, "worker.min.js"));
for (const f of ["tesseract-core-lstm.wasm.js", "tesseract-core-simd-lstm.wasm.js", "tesseract-core-lstm.js", "tesseract-core-lstm.wasm", "tesseract-core-simd-lstm.js", "tesseract-core-simd-lstm.wasm"]) {
  if (existsSync(join(core, f))) cpSync(join(core, f), join(out, f));
}
cpSync(join(eng, "4.0.0_best_int", "eng.traineddata.gz"), join(out, "lang", "eng.traineddata.gz"));
console.log("[ocr] assets copied to public/ocr");
