import Image from "next/image";
import Link from "next/link";
import { ArrowDown, ArrowUpRight, HeartHandshake, BookOpen, Send, Check } from "lucide-react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import FadeContent from "@/components/react-bits/FadeContent";
import { buttonClass } from "@/components/ui/Button";
import styles from "./about.module.css";

const MODEL = [
  { title: "Win", Icon: HeartHandshake, desc: "Bringing people to Christ through evangelism, outreach, and the preaching of the Gospel." },
  { title: "Build", Icon: BookOpen, desc: "Nurturing believers through the Word of God, prayer, fellowship, discipleship, and spiritual development." },
  { title: "Send", Icon: Send, desc: "Releasing believers to influence communities and the world through service, leadership, and Kingdom impact." },
];

const FOUNDATION = [
  "The Lordship of Jesus Christ",
  "Transforming Power of the Holy Spirit",
  "Authority of Scripture",
  "Prayer",
  "Discipleship",
  "Evangelism",
  "Christian Growth & Maturity",
];

export default function AboutPage() {
  return (
    <>
      <Navbar />
      <main id="main-content" className={styles.page}>
        <section className={`hero-aura ${styles.hero}`} aria-labelledby="about-title">
          <div className={styles.heroGrid}>
            <div className={styles.introduction}>
              <h1 id="about-title" className={`font-headline ${styles.title}`}>Heartbeat <br />of God</h1>
              <p className={`font-headline ${styles.tagline}`}>“A Reason to Live”</p>
              <div className={styles.vision}>
                <h2 id="vision-title" className="font-headline">To bring men to the sense of God’s divine presence.</h2>
                <p>We exist to help people encounter Christ, grow spiritually, and influence the world through the power of the Holy Spirit.</p>
              </div>
              <div className={styles.heroActions}>
                <Link href="/connect" className={buttonClass("gold")}>Connect With Us <ArrowUpRight size={17} aria-hidden /></Link>
                <a href="#mission" className={styles.missionLink}>Explore our mission <ArrowDown size={16} aria-hidden /></a>
              </div>
            </div>
            <FadeContent trigger="mount" duration={0.65} initialOpacity={0.45} ease="power3.out" className={styles.portraitReveal} data-react-bits="FadeContent">
              <figure className={styles.portrait}>
                <div className={styles.portraitImage}>
                  <Image
                    src="/pastor-amos-2026.jpg"
                    alt="Pastor Amos Unogwu, Founder and Lead Pastor of Heartbeat of God"
                    fill
                    preload
                    sizes="(min-width: 1024px) 42vw, (min-width: 640px) 70vw, 100vw"
                    className="object-cover object-[65%_center]"
                  />
                  <div aria-hidden className={styles.portraitShade} />
                </div>
                <figcaption className={styles.caption}>
                  <span>Founder &amp; Lead Pastor</span>
                  <strong className="font-headline">Pastor Amos Unogwu</strong>
                  <span className={styles.captionNote}>Leading the Vision</span>
                </figcaption>
              </figure>
            </FadeContent>
          </div>
        </section>

        <section id="mission" className={styles.mission} aria-labelledby="model-title">
          <div className={styles.container}>
            <header className={styles.sectionHeading}>
              <h2 id="model-title" className="font-headline">Win <span>•</span> Build <span>•</span> Send</h2>
              <p>The Mission Model</p>
            </header>
            <ul className={styles.model}>
              {MODEL.map(({ title, Icon, desc }) => (
                <li key={title}>
                  <Icon size={28} strokeWidth={1.5} aria-hidden />
                  <h3 className="font-headline">{title}</h3>
                  <p>{desc}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className={styles.foundation} aria-labelledby="foundation-title">
          <div className={styles.container}>
            <div className={styles.foundationGrid}>
              <header>
                <h2 id="foundation-title" className="font-headline">Spiritual<br className="hidden lg:block" /> Foundation</h2>
                <p className={styles.foundationIntro}>What We Stand On</p>
              </header>
              <ul className={styles.beliefs}>
                {FOUNDATION.map((item) => (
                  <li key={item}><Check size={18} strokeWidth={1.5} aria-hidden /><span>{item}</span></li>
                ))}
              </ul>
            </div>
            <blockquote className={`font-headline ${styles.quote}`}>
              “We believe that the Holy Spirit reveals truth, empowers believers, produces transformation, enables Christian witness, and leads believers into spiritual maturity.”
            </blockquote>
            <div className={styles.closingActions}>
              <Link href="/login?mode=signup&callbackUrl=%2Fadmin%3Fview%3Dprofile" className={buttonClass("dark")}>Create your member profile <ArrowUpRight size={17} aria-hidden /></Link>
              <Link href="/connect" className={styles.connectLink}>Connect With Us <ArrowUpRight size={17} aria-hidden /></Link>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
