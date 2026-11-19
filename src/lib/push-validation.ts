import { createECDH, ECDH } from "node:crypto";
import { TrainingError, object, text } from "./training-validation";

type Environment = Record<string, string | undefined>;
export interface BrowserPushSubscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

function bytes(value: unknown, length: number): Buffer {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]+$/.test(value))
    throw new TrainingError("Invalid notification key.");
  const decoded = Buffer.from(value, "base64url");
  if (decoded.length !== length || decoded.toString("base64url") !== value)
    throw new TrainingError("Invalid notification key.");
  return decoded;
}

export function validatePushSubscription(
  input: unknown,
): BrowserPushSubscription {
  const v = object(input),
    endpoint = text(v.endpoint, "Notification endpoint", 2048),
    keys = object(v.keys);
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    throw new TrainingError("Invalid notification endpoint.");
  }
  const host = url.hostname.toLowerCase();
  const trusted =
    host === "fcm.googleapis.com" ||
    host === "web.push.apple.com" ||
    host === "updates.push.services.mozilla.com" ||
    host.endsWith(".push.services.mozilla.com") ||
    host.endsWith(".notify.windows.com");
  if (
    !trusted ||
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    url.hash
  )
    throw new TrainingError("Unsupported notification service.");
  const p256dh = bytes(keys.p256dh, 65),
    auth = bytes(keys.auth, 16);
  try {
    ECDH.convertKey(p256dh, "prime256v1");
  } catch {
    throw new TrainingError("Invalid notification key.");
  }
  return {
    endpoint,
    keys: {
      p256dh: p256dh.toString("base64url"),
      auth: auth.toString("base64url"),
    },
  };
}

export function readPushConfig(env: Environment = process.env) {
  try {
    if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY || !env.VAPID_SUBJECT)
      return null;
    const publicBytes = bytes(env.VAPID_PUBLIC_KEY, 65),
      privateBytes = bytes(env.VAPID_PRIVATE_KEY, 32);
    const ec = createECDH("prime256v1");
    ec.setPrivateKey(privateBytes);
    if (!ec.getPublicKey().equals(publicBytes)) return null;
    const subject = env.VAPID_SUBJECT.trim(),
      url = new URL(subject);
    if (url.protocol === "mailto:") {
      if (
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(url.pathname) ||
        url.search ||
        url.hash
      )
        return null;
    } else if (
      url.protocol !== "https:" ||
      url.hostname === "localhost" ||
      url.username ||
      url.password ||
      url.hash
    )
      return null;
    return {
      subject,
      publicKey: env.VAPID_PUBLIC_KEY,
      privateKey: env.VAPID_PRIVATE_KEY,
    };
  } catch {
    return null;
  }
}
