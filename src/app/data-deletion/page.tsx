import type { Metadata } from "next";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";

export const metadata: Metadata = {
  title: "Delete Your Data | Heartbeat of God",
  description: "How to request deletion of your personal information from Heartbeat of God.",
  alternates: { canonical: "https://heartbeatofgod.ca/data-deletion" },
};

const steps = [
  "Email heartbeatofgodf@gmail.com with subject Delete my data, or message us on WhatsApp with words Delete my data.",
  "Tell us phone number and/or email address you used with us, so we can find your records.",
  "We will confirm your request and delete your information from our ministry systems within 30 days, except where we must keep a record by law.",
];

export default function DataDeletionPage() {
  return (
    <>
      <Navbar />
      <main id="main-content" className="bg-white pt-32 pb-20 md:pt-40 md:pb-28">
        <div className="mx-auto max-w-3xl px-6">
          <h1 className="text-4xl md:text-5xl font-bold tracking-tight text-neutral-900">
            Delete Your Data — Heartbeat of God
          </h1>
          <p className="mt-4 text-sm text-neutral-500">
            Last updated: December 20, 2026
          </p>
          <p className="mt-8 text-lg leading-relaxed text-neutral-700">
            You can ask us to delete the personal information we hold about
            you, including your WhatsApp contact details and message history
            with us.
          </p>
          <h2 className="mt-10 text-2xl font-bold text-neutral-900">
            To request deletion
          </h2>
          <ol className="mt-4 list-decimal space-y-3 pl-6 text-lg leading-relaxed text-neutral-700">
            {steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <p className="mt-8 text-lg leading-relaxed text-neutral-700">
            Replying STOP on WhatsApp stops future broadcast messages
            immediately; it does not by itself delete past records — use
            steps above for full deletion.
          </p>
        </div>
      </main>
      <Footer />
    </>
  );
}
