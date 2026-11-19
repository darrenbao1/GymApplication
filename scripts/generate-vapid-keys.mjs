import * as webpush from "web-push";

// Generate once per environment and keep the same pair across deployments.
const keys = webpush.generateVAPIDKeys();
console.log(
  `VAPID_PUBLIC_KEY=${keys.publicKey}\nVAPID_PRIVATE_KEY=${keys.privateKey}\nVAPID_SUBJECT=mailto:you@example.com`,
);
