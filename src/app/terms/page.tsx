import type { Metadata } from "next";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";

export const metadata: Metadata = {
  title: "Terms of Service | Heartbeat of God",
  description: "Terms of Service for Heartbeat of God.",
  alternates: { canonical: "https://heartbeatofgod.ca/terms" },
};

const paragraphs = [
  "By using heartbeatofgod.ca or messaging Heartbeat of God on WhatsApp, you agree to these terms.",
  "Our website, devotionals, and messages are provided for ministry and informational purposes. You agree to use them lawfully and respectfully, and not to misuse our messaging channels (for example spam, harassment, or impersonation).",
  "Content on this site (text, images, audio, video) belongs to Heartbeat of God Foundation Canada Inc. or its licensors, unless stated otherwise. You may share links and short excerpts with credit.",
  "Service times, events, and links may change; we will update the website and channels as needed.",
  "To the extent permitted by law, we are not liable for losses arising from use of the site or messages.",
  "These terms are governed by the laws of Manitoba, Canada.",
  "Contact: heartbeatofgodf@gmail.com.",
];

export default function TermsPage() {
  return (
    <>
      <Navbar />
      <main id="main-content" className="bg-white pt-32 pb-20 md:pt-40 md:pb-28">
        <div className="mx-auto max-w-3xl px-6">
          <h1 className="text-4xl md:text-5xl font-bold tracking-tight text-neutral-900">
            Terms of Service — Heartbeat of God
          </h1>
          <p className="mt-4 text-sm text-neutral-500">
            Last updated: December 20, 2026
          </p>
          {paragraphs.map((paragraph) => (
            <p
              key={paragraph}
              className="mt-6 text-lg leading-relaxed text-neutral-700"
            >
              {paragraph}
            </p>
          ))}
        </div>
      </main>
      <Footer />
    </>
  );
}
