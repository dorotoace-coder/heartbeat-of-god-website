import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Production messaging stays disabled. The account-scoped pilot has its own gate.
  ...(process.env.VERCEL_ENV === "production" && {
    env: {
      NEXT_PUBLIC_WA_PREFERENCES: "false",
      NEXT_PUBLIC_WHATSAPP_FRONT_DESK: "",
      NEXT_PUBLIC_WA_PRODUCTION_PILOT: process.env.HBG_WA_PRODUCTION_PILOT === "true" ? "true" : "false",
    },
  }),
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "heartbeatofgod.foundation" }],
        destination: "https://heartbeatofgod.ca/:path*",
        permanent: true,
      },
      {
        source: "/:path*",
        has: [{ type: "host", value: "www.heartbeatofgod.foundation" }],
        destination: "https://heartbeatofgod.ca/:path*",
        permanent: true,
      },
      {
        source: "/:path*",
        has: [{ type: "host", value: "hbgmedia.heartbeatofgod.foundation" }],
        destination: "https://heartbeatofgod.ca/:path*",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
