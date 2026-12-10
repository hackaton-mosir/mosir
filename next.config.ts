import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // The facility calendar tab became "Grafiki i dane"; keep old links (README, bookmarks) working.
  async redirects() {
    return [{ source: "/panel/obiekty/:id/kalendarz", destination: "/panel/obiekty/:id/grafiki", permanent: false }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
