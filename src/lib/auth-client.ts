"use client";

import { createAuthClient } from "better-auth/react";

// Same-origin requests work on both dev/prod without baking a URL into the image.
export const authClient = createAuthClient();
