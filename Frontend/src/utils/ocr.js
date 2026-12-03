/**
 * On-device OCR (Tesseract compiled to WebAssembly). Loaded only when the user
 * taps "Scan bill" / "Scan ticket" (lazy import), served from /ocr on our own
 * domain. Images are shrunk and converted to high-contrast greyscale first,
 * which roughly doubles accuracy on phone photos of paper bills.
 */
let workerPromise = null;

const getWorker = async (onProgress) => {
  if (!workerPromise) {
    workerPromise = (async () => {
      const { createWorker } = await import("tesseract.js");
      const worker = await createWorker("eng", 1, {
        workerPath: "/ocr/worker.min.js",
        corePath: "/ocr",
        langPath: "/ocr/lang",
        gzip: true,
        logger: (m) => workerPromise?.onProgress?.(m),
      });
      return worker;
    })();
    workerPromise.catch(() => { workerPromise = null; });
  }
  workerPromise.onProgress = onProgress;
  return workerPromise;
};

const loadImage = (file) =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("That file isn't an image we can read.")); };
    img.src = url;
  });

/** Downscale to <= 1800 px, greyscale, stretch contrast. Returns a canvas. */
export const prepareImage = async (file) => {
  const img = await loadImage(file);
  const scale = Math.min(1, 1800 / Math.max(img.width, img.height));
  const w = Math.round(img.width * scale), h = Math.round(img.height * scale);
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h);
  const px = data.data;
  let min = 255, max = 0;
  for (let i = 0; i < px.length; i += 4) {
    const g = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    px[i] = g;
    if (g < min) min = g;
    if (g > max) max = g;
  }
  const span = Math.max(1, max - min);
  for (let i = 0; i < px.length; i += 4) {
    const v = ((px[i] - min) / span) * 255;
    px[i] = px[i + 1] = px[i + 2] = v;
  }
  ctx.putImageData(data, 0, 0);
  return c;
};

/** SHA-256 of the original file - identical photos can't be logged twice. */
export const fileHash = async (file) => {
  const buf = await file.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
};

export const readText = async (file, onProgress) => {
  if (file.size > 15 * 1024 * 1024) throw new Error("Photo is larger than 15 MB - try a smaller one.");
  const [canvas, worker] = await Promise.all([prepareImage(file), getWorker(onProgress)]);
  const { data } = await worker.recognize(canvas);
  return { text: data.text || "", confidence: (data.confidence || 0) / 100 };
};
