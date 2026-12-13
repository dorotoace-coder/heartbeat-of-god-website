import Link from "next/link";
import { notFound } from "next/navigation";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { partnershipAreas } from "@/lib/partnership/catalogue";
import { areaDetails } from "@/lib/partnership/details";
import PhotoFade from "@/components/partnership/PhotoFade";

export function generateStaticParams() {
  return partnershipAreas.map((area) => ({ area: area.id }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ area: string }>;
}) {
  const { area } = await params;
  const found = partnershipAreas.find((a) => a.id === area);
  if (!found) return { title: "Partnership" };
  return { title: `${found.title} · Partnership`, description: found.description };
}

export default async function PartnershipAreaPage({
  params,
}: {
  params: Promise<{ area: string }>;
}) {
  const { area } = await params;
  const index = partnershipAreas.findIndex((a) => a.id === area);
  if (index < 0) notFound();
  const info = partnershipAreas[index];
  const detail = areaDetails[info.id];
  const others = partnershipAreas.filter((a) => a.id !== info.id);
  return (
    <>
      <Navbar />
      <main id="main-content" className="bg-[#f7f4fa] px-4 py-12 sm:px-8">
        <div className="mx-auto max-w-4xl space-y-8 text-[#2e1252]">
          <Link href="/partnership" className="text-sm font-semibold text-purple-700">
            ← All partnership areas
          </Link>
          <header className="rounded-3xl bg-[#2e1252] p-7 text-white sm:p-12">
            <p className="text-xs font-semibold uppercase tracking-[.2em] text-purple-200">
              0{index + 1} · {info.lane}
            </p>
            <h1 className="mt-4 font-serif text-4xl leading-tight sm:text-6xl">{info.title}</h1>
            {detail.tagline && (
              <p className="mt-3 font-serif text-xl text-[#E9B471]">{detail.tagline}</p>
            )}
            <p className="mt-5 max-w-2xl leading-7 text-purple-100">{detail.intro}</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                href={`/partnership?area=${info.id}#join-partnership`}
                className="inline-flex min-h-12 items-center rounded-xl bg-white px-5 font-semibold text-purple-950"
              >
                Become a partner
              </Link>
              <Link
                href="/give"
                className="inline-flex min-h-12 items-center rounded-xl border border-purple-300 px-5 font-semibold text-white"
              >
                Give once
              </Link>
            </div>
          </header>

          {detail.photos && detail.photos.length > 0 ? (
            <PhotoFade photos={detail.photos} />
          ) : detail.photo && (
            <figure className="overflow-hidden rounded-2xl border border-purple-200 bg-[#EEE9F5]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={detail.photo.src}
                alt={detail.photo.alt}
                loading="lazy"
                className="mx-auto max-h-[560px] w-auto max-w-full"
              />
              <figcaption className="bg-white px-5 py-3 text-sm text-slate-600">{detail.photo.caption}</figcaption>
            </figure>
          )}

          {detail.vision && (
            <section aria-labelledby="vision">
              <h2 id="vision" className="font-serif text-3xl">The vision</h2>
              <p className="mt-2 text-sm text-slate-600">
                From ground to glory. Images are an artist&apos;s impression of what we are building toward.
              </p>
              <ol className="mt-5 grid gap-4 sm:grid-cols-2">
                {detail.vision.map((step, i) => (
                  <li key={step.src} className="overflow-hidden rounded-2xl border border-purple-200 bg-white">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={step.src}
                      alt={step.alt}
                      loading={i < 2 ? "eager" : "lazy"}
                      className="aspect-video w-full object-cover"
                    />
                    <p className="p-4 text-sm leading-6 text-slate-700">
                      <strong className="mr-2 text-purple-700">{i + 1}.</strong>
                      {step.caption}
                    </p>
                  </li>
                ))}
              </ol>
            </section>
          )}

          <section aria-labelledby="supports" className="rounded-2xl border border-purple-200 bg-white p-6 sm:p-8">
            <h2 id="supports" className="font-serif text-3xl">What your giving supports</h2>
            <ul className="mt-5 space-y-3">
              {detail.supports.map((item) => (
                <li key={item} className="flex gap-3 leading-7 text-slate-700">
                  <span aria-hidden className="mt-2.5 h-2 w-2 shrink-0 rounded-full bg-[#E9B471]" />
                  {item}
                </li>
              ))}
            </ul>
          </section>

          {detail.sections && (
            <div className="grid gap-4 sm:grid-cols-2">
              {detail.sections.map((sec) => (
                <section key={sec.title} className="rounded-2xl border border-purple-200 bg-white p-6">
                  <h2 className="font-serif text-2xl">{sec.title}</h2>
                  <ul className="mt-4 space-y-2">
                    {sec.items.map((item) => (
                      <li key={item} className="flex gap-3 text-sm leading-6 text-slate-700">
                        <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#E9B471]" />
                        {item}
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}

          {detail.quote && (
            <p className="text-center font-serif text-2xl leading-9 text-[#2e1252]">“{detail.quote}”</p>
          )}

          <section aria-labelledby="promise" className="rounded-2xl bg-[#2e1252] p-6 text-white sm:p-8">
            <h2 id="promise" className="font-serif text-3xl">The promise</h2>
            <blockquote className="mt-5 border-l-4 border-[#E9B471] pl-5 font-serif text-xl leading-8">
              “{detail.scripture.text}”
              <footer className="mt-3 text-sm font-sans text-[#E9B471]">{detail.scripture.reference} (KJV)</footer>
            </blockquote>
            <p className="mt-6 leading-7 text-purple-100">{detail.blessing}</p>
          </section>

          <section aria-labelledby="testimonies">
            <h2 id="testimonies" className="font-serif text-3xl">Testimonies</h2>
            <div className="mt-5 grid gap-4">
              {detail.testimonies.map((t) => (
                <figure key={t.quote} className="rounded-2xl border border-purple-200 bg-white p-6">
                  <blockquote className="leading-7 text-slate-700">“{t.quote}”</blockquote>
                  <figcaption className="mt-3 text-sm font-semibold text-purple-800">
                    {t.name}
                    {t.sample && (
                      <span className="ml-2 font-normal text-slate-500">· Sample testimony</span>
                    )}
                  </figcaption>
                </figure>
              ))}
            </div>
            <p className="mt-4 text-sm leading-6 text-slate-600">
              Has God done something through this work in your life?{" "}
              <Link href="/connect" className="font-semibold text-purple-700 underline">
                Share your testimony
              </Link>
              .
            </p>
          </section>

          <section className="rounded-2xl border border-purple-200 bg-white p-6 sm:p-8">
            <h2 className="font-serif text-3xl">Stand with {info.title}</h2>
            <p className="mt-3 leading-7 text-slate-600">
              Give once, or make a weekly or monthly commitment you can manage.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link
                href={`/partnership?area=${info.id}#join-partnership`}
                className="inline-flex min-h-12 items-center rounded-xl bg-[#2e1252] px-5 font-semibold text-white"
              >
                Become a partner
              </Link>
              <Link
                href="/give"
                className="inline-flex min-h-12 items-center rounded-xl border border-purple-200 px-5 font-semibold text-purple-950"
              >
                Give once
              </Link>
            </div>
          </section>

          <nav aria-label="Other partnership areas">
            <h2 className="font-serif text-2xl">Other areas</h2>
            <div className="mt-4 flex flex-wrap gap-2">
              {others.map((o) => (
                <Link
                  key={o.id}
                  href={`/partnership/${o.id}`}
                  className="rounded-full border border-purple-200 bg-white px-4 py-2 text-sm font-semibold text-purple-900"
                >
                  {o.title}
                </Link>
              ))}
            </div>
          </nav>
        </div>
      </main>
      <Footer />
    </>
  );
}
