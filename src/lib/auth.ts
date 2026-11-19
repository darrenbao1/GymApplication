import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { getDb } from "@/lib/db";
import { authCookiePrefix, readAuthConfig } from "@/lib/auth-config";

function createAuth() {
  const config = readAuthConfig(process.env);
  return betterAuth({
    appName: "GymTracker",
    baseURL: config.baseURL,
    secret: config.secret,
    trustedOrigins: [config.baseURL],
    advanced: { cookiePrefix: authCookiePrefix(config.baseURL) },
    database: prismaAdapter(getDb(), { provider: "postgresql" }),
    emailAndPassword: { enabled: false },
    socialProviders: config.google
      ? { google: { ...config.google, overrideUserInfoOnSignIn: true } }
      : {},
    plugins: [nextCookies()],
  });
}

let instance: ReturnType<typeof createAuth> | undefined;
// Lazy initialization keeps builds independent of runtime secrets/database access.
export function getAuth() {
  return (instance ??= createAuth());
}
