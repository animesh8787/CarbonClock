import { lazy, Suspense } from "react";

/**
 * The animated WebGL background (ogl) loads after the sign-in form has
 * painted, so a slow phone sees the form immediately; the aurora fades in.
 */
// A decorative background must never break the page: if its chunk can't load
// (offline, new deploy), we simply draw nothing.
const Aurora = lazy(() => import("./Aurora").catch(() => ({ default: () => null })));

export default function AuroraLazy(props) {
  return (
    <Suspense fallback={null}>
      <Aurora {...props} />
    </Suspense>
  );
}
