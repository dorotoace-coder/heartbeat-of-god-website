import type { Metadata } from "next";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";

export const metadata: Metadata = {
  title: "Privacy Policy | Heartbeat of God",
  description:
    "Privacy Policy for Heartbeat of God, a ministry of Heartbeat of God Foundation Canada Inc.",
  alternates: { canonical: "https://heartbeatofgod.ca/privacy" },
};

type Section = {
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
};

const sections: Section[] = [
  {
    heading: "What we collect",
    bullets: [
      "Contact details you give us: name, phone number, email address.",
      "Messages you send us, including WhatsApp messages, prayer requests, and form submissions.",
      "Basic technical information from your visit to our website (such as pages viewed), used to keep the site working and secure.",
    ],
  },
  {
    heading: "How we use it",
    bullets: [
      "To reply to you, pray with you, and follow up on requests you make.",
      "To send ministry updates, service invitations, and daily devotionals you have asked to receive.",
      "To welcome new members and connect you with ministry teams you choose.",
      "To operate and improve our website and messaging.",
    ],
  },
  {
    heading: "WhatsApp messaging",
    paragraphs: [
      "When you message us on WhatsApp or agree to receive messages from us, your messages are processed through Meta Platforms' WhatsApp Business Platform. Meta's own privacy policy also applies. We only send broadcast/template messages to people who have agreed to receive them. Reply STOP at any time to stop receiving them.",
    ],
  },
  {
    heading: "What we do not do",
    bullets: [
      "We do not sell your personal information.",
      "We do not share your information with third parties for their own marketing.",
      "Prayer requests are treated as confidential within the ministry team handling them.",
    ],
  },
  {
    heading: "Sharing",
    paragraphs: [
      "We share information only with service providers who help us operate (for example Meta/WhatsApp for messaging and our website host), or where required by law.",
    ],
  },
  {
    heading: "Keeping and deleting",
    paragraphs: [
      "We keep your information only as long as needed for the purpose you gave it. You may ask us to access, correct, or delete your personal information at any time — see our Data Deletion page or contact us.",
    ],
  },
  {
    heading: "Children",
    paragraphs: [
      "Our services are directed to adults. We do not knowingly collect personal information from children without a parent or guardian's involvement.",
    ],
  },
  {
    heading: "Contact",
    paragraphs: [
      "Heartbeat of God Foundation Canada Inc., Winnipeg, Manitoba, Canada. Email: heartbeatofgodf@gmail.com. Website: heartbeatofgod.ca.",
    ],
  },
  {
    heading: "Changes",
    paragraphs: [
      "If we update this policy, we will post the new version on this page with a new date.",
    ],
  },
];

export default function PrivacyPage() {
  return (
    <>
      <Navbar />
      <main id="main-content" className="bg-white pt-32 pb-20 md:pt-40 md:pb-28">
        <div className="mx-auto max-w-3xl px-6">
          <h1 className="text-4xl md:text-5xl font-bold tracking-tight text-neutral-900">
            Privacy Policy — Heartbeat of God
          </h1>
          <p className="mt-4 text-sm text-neutral-500">
            Last updated: December 20, 2026
          </p>
          <p className="mt-8 text-lg leading-relaxed text-neutral-700">
            Heartbeat of God is a ministry of Heartbeat of God Foundation
            Canada Inc., based in Winnipeg, Manitoba, Canada. This policy
            explains what personal information we collect through
            heartbeatofgod.ca and our WhatsApp messaging, and how we use it.
          </p>
          {sections.map((section) => (
            <section key={section.heading} className="mt-10">
              <h2 className="text-2xl font-bold text-neutral-900">
                {section.heading}
              </h2>
              {section.paragraphs?.map((paragraph) => (
                <p
                  key={paragraph}
                  className="mt-4 leading-relaxed text-neutral-700"
                >
                  {paragraph}
                </p>
              ))}
              {section.bullets ? (
                <ul className="mt-4 list-disc space-y-2 pl-6 leading-relaxed text-neutral-700">
                  {section.bullets.map((bullet) => (
                    <li key={bullet}>{bullet}</li>
                  ))}
                </ul>
              ) : null}
            </section>
          ))}
        </div>
      </main>
      <Footer />
    </>
  );
}
