import type { MetadataRoute } from "next";
import { BASE_PATH } from "@/config/base-path";

/** Makes "Add to Home Screen" install the site as an app. On an iPad, alerts only work that way. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: `${BASE_PATH}/`,
    name: "Airport · study tracker",
    short_name: "Airport",
    description: "Track your study hours. Every week builds a plane on your airport island.",
    start_url: BASE_PATH || "/",
    scope: `${BASE_PATH}/`.replace(/\/$/, "") || "/",
    display: "standalone",
    background_color: "#5cb2c4",
    theme_color: "#b8501f",
    icons: [192, 512].map((n) => ({ src: `${BASE_PATH}/icon-${n}.png`, sizes: `${n}x${n}`, type: "image/png" })),
  };
}
