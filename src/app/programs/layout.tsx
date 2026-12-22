import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Programs & Calendar",
  description: "Explore upcoming Heartbeat of God events, weekly services, and the ministry calendar.",
  path: "/programs",
});

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
