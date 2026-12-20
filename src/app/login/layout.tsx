import type { Metadata } from "next";

const title = "Heartbeat of God | A Reason to Live";
const description = "To bring men into the sense of God’s divine presence.";
const images = [{ url: "/login/share-image", width: 1200, height: 630, alt: title }];

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  openGraph: { type: "website", url: "/login", title, description, images },
  twitter: { card: "summary_large_image", title, description, images },
};

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return children;
}
