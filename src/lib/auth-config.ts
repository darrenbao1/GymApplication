import { createHash } from "node:crypto";

type Environment = Record<string, string | undefined>;

export function authCookiePrefix(baseURL: string) {
  // Browser cookies are shared across ports. Give each app origin its own names.
  return `socialgym-${createHash("sha256").update(baseURL).digest("hex").slice(0, 12)}`;
}

export function readAuthConfig(env: Environment) {
  for (const key of ["DATABASE_URL", "BETTER_AUTH_URL", "BETTER_AUTH_SECRET"]) {
    if (!env[key]?.trim()) throw new Error(`${key} must be configured`);
  }
  if (env.BETTER_AUTH_SECRET!.length < 32)
    throw new Error("BETTER_AUTH_SECRET must have at least 32 characters");
  let url: URL;
  try {
    url = new URL(env.BETTER_AUTH_URL!);
  } catch {
    throw new Error("BETTER_AUTH_URL must be a valid HTTP(S) origin");
  }
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.pathname !== "/" ||
    url.search ||
    url.hash ||
    url.username ||
    url.password
  ) {
    throw new Error(
      "BETTER_AUTH_URL must be an HTTP(S) origin without a path or credentials",
    );
  }
  const clientId = env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
  if (Boolean(clientId) !== Boolean(clientSecret))
    throw new Error("Provide both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET");
  return {
    databaseURL: env.DATABASE_URL!,
    baseURL: url.origin,
    secret: env.BETTER_AUTH_SECRET!,
    google: clientId && clientSecret ? { clientId, clientSecret } : undefined,
  };
}
