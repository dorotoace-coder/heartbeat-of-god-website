import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Phase A ships the code for review with WhatsApp disabled in production.
  ...(process.env.VERCEL_ENV === "production" && {
    env: {
      NEXT_PUBLIC_WA_PREFERENCES: "false",
      NEXT_PUBLIC_WHATSAPP_FRONT_DESK: "",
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
