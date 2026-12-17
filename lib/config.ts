export const STAMPS_PER_REWARD = 10;
export const CODE_VALIDITY_MINUTES = 15;
// Short grace after expiry so a code read out at the last second still works (AC-9).
export const CODE_GRACE_SECONDS = 120;
export const SESSION_HOURS = 12;
export const MAX_BATCH = 100;

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set`);
  return v;
}

export const env = {
  get databaseUrl() { return need("DATABASE_URL"); },
  get sessionSecret() { return need("SESSION_SECRET"); },
  get appBaseUrl() { return need("APP_BASE_URL").replace(/\/$/, ""); },
  get googleReviewUrl() { return process.env.GOOGLE_REVIEW_URL ?? ""; },
  get instagramHandle() { return (process.env.INSTAGRAM_HANDLE ?? "").replace(/^@/, ""); },
};
