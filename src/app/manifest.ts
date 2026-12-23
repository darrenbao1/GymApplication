import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "GymTracker",
    short_name: "GymTracker",
    description: "Track your lifts, workouts and rest time.",
    start_url: "/workout",
    scope: "/",
    display: "standalone",
    background_color: "#f4f6ff",
    theme_color: "#f4f6ff",
    icons: [
      {
        src: "/icons/gt-blue-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/gt-blue-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/gt-blue-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
