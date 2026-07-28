// Vercel injects VERCEL_PROJECT_PRODUCTION_URL (stable) and VERCEL_URL
// (per-deployment) automatically — no custom domain yet, so this is
// how absolute URLs (required for Open Graph images) get built
// without hardcoding the *.vercel.app address anywhere.
export function getSiteUrl(): string {
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL}`;
  }
  return "http://localhost:3000";
}
