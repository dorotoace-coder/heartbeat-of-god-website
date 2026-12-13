import type { PartnershipArea } from "./catalogue";

export interface AreaDetail {
  intro: string;
  supports: string[];
  scripture: { text: string; reference: string };
  blessing: string;
  /**
   * PLACEHOLDER testimonies. These are samples shown until real partner
   * testimonies are collected. Replace or add to them here, and set
   * `sample: false` on a real one. Use first names or initials only.
   */
  testimonies: { quote: string; name: string; sample: boolean }[];
  /** Optional short line under the title. */
  tagline?: string;
  /** Optional extra sections, each a heading and short points. */
  sections?: { title: string; items: string[] }[];
  /** Optional closing quote for the area. */
  quote?: string;
  /** Optional photo shown under the header. */
  photo?: { src: string; alt: string; caption: string };
  /** Optional set of photos that cross-fade; used instead of photo when present. */
  photos?: { src: string; alt: string; caption: string }[];
  /** Optional vision journey. Images are artist's impressions, not photos. */
  vision?: { src: string; alt: string; caption: string }[];
}

export const areaDetails: Record<PartnershipArea, AreaDetail> = {
  clt: {
    photo: {
      src: "/images/partnership/clt.webp",
      alt: "HBG team members in purple HBG T-shirts with usher and media badges",
      caption: "Our serving team, raised up through teaching and discipleship.",
    },
    intro:
      "CLT devotionals and teaching resources help believers grow in the Word every day, at home, at work and in small groups.",
    supports: [
      "Writing, editing and producing CLT devotionals",
      "Printing and distributing devotionals to members and new believers",
      "Teaching resources for small groups and discipleship classes",
    ],
    scripture: {
      text: "And the things that thou hast heard of me among many witnesses, the same commit thou to faithful men, who shall be able to teach others also.",
      reference: "2 Timothy 2:2",
    },
    blessing:
      "As you help others grow in the Word, we pray the Word will dwell in you richly and your own life will bear lasting fruit.",
    testimonies: [
      {
        quote:
          "The CLT devotional became my morning habit. I finally understand how to study the Bible on my own.",
        name: "A CLT reader",
        sample: true,
      },
    ],
  },
  "salvation-challenge": {
    photo: {
      src: "/images/partnership/salvation-challenge-prayer.webp",
      alt: "A minister laying hands on two young men in prayer",
      caption: "Praying with new believers. No one is left alone.",
    },
    intro:
      "The Salvation Challenge takes the gospel to the streets and follows up with every new believer so no one is left alone.",
    supports: [
      "Outreach materials and gospel tracts",
      "Evangelism events and community outreach",
      "Follow-up and care for new believers",
    ],
    scripture: {
      text: "And they that be wise shall shine as the brightness of the firmament; and they that turn many to righteousness as the stars for ever and ever.",
      reference: "Daniel 12:3",
    },
    blessing:
      "Every soul reached through your giving is a seed in eternity. We pray you share in the joy and reward of the harvest.",
    testimonies: [
      {
        quote:
          "Someone handed me a tract outside a store and invited me to church. A team called me that week. I gave my life to Christ.",
        name: "A new believer",
        sample: true,
      },
    ],
  },
  "church-building": {
    intro:
      "The Church Building Project gives the local assembly a home where people can worship, learn and be cared for.",
    supports: [
      "Approved building and development needs",
      "Repairs, equipment and facilities for worship",
      "A welcoming space for services, classes and community care",
    ],
    scripture: {
      text: "The glory of this latter house shall be greater than of the former, saith the LORD of hosts: and in this place will I give peace.",
      reference: "Haggai 2:9",
    },
    blessing:
      "As you build God's house, we pray He builds your house too, with peace, stability and provision.",
    testimonies: [
      {
        quote:
          "Giving to the building felt like planting something for my children. One day they'll worship in the place we helped build.",
        name: "A building partner",
        sample: true,
      },
    ],
    vision: [
      {
        src: "/images/church-building/church-build-1-start.webp",
        alt: "Concrete foundation being laid on a cleared building site",
        caption: "Breaking ground: the foundation is laid.",
      },
      {
        src: "/images/church-building/church-build-2-halfway.webp",
        alt: "Church building halfway up, with steel frame, roof trusses and a crane",
        caption: "Rising: walls and roof take shape.",
      },
      {
        src: "/images/church-building/church-build-3-auditorium.webp",
        alt: "Finished auditorium with violet chairs, stage lighting and the HBG sign",
        caption: "Finished: a modern auditorium ready for worship.",
      },
      {
        src: "/images/church-building/church-build-4-opening.webp",
        alt: "Church members cutting a red ribbon at the entrance of the new HBG building",
        caption: "Opening day: the doors open to the city.",
      },
    ],
  },
  "hbg-tv": {
    photo: {
      src: "/images/partnership/hbg-tv.webp",
      alt: "A minister in a grey suit speaking into a microphone",
      caption: "Taking the message beyond the walls of the church.",
    },
    intro:
      "HBG TV carries the message beyond the four walls through broadcasts, livestreams and recorded teaching.",
    supports: [
      "Livestreaming Sunday services and Wednesday Live",
      "Recording and editing teaching for online audiences",
      "Equipment and airtime for broadcasts",
    ],
    scripture: {
      text: "Go ye into all the world, and preach the gospel to every creature.",
      reference: "Mark 16:15",
    },
    blessing:
      "Your giving puts the gospel on screens you'll never see. We pray your own voice and influence grow wherever God sends you.",
    testimonies: [
      {
        quote:
          "I watched the livestream from another country during a hard season. The message gave me hope to keep going.",
        name: "An HBG TV viewer",
        sample: true,
      },
    ],
  },
  "feed-the-future": {
    photos: [
      {
        src: "/images/partnership/feed-the-future-children.webp",
        alt: "A minister sitting with smiling children, holding a little girl on his knee",
        caption: "Time with the children we serve.",
      },
      {
        src: "/images/partnership/feed-the-future.webp",
        alt: "Volunteers in violet T-shirts serving hot meals and water to young people under a canopy on a busy Akute street",
        caption: "Artist’s impression: a weekly Feed the Future outreach in Akute.",
      },
    ],
    tagline: "Stabilizing youth today. Securing tomorrow.",
    intro:
      "Feed the Future — Akute Youth Outreach gives vulnerable young people in Akute, Ogun State, on the Lagos border, a hot meal every week, with dignity, care and a path forward.",
    supports: [
      "Hot, nutritious meals and drinks every week",
      "Take-away packs for the most vulnerable",
      "Prayer, counselling and follow-up care",
      "Referrals to school support, skills training and church programmes",
    ],
    sections: [
      {
        title: "Where we serve",
        items: [
          "Akute, Ogun State, on the Lagos border",
          "Right opposite Royal Prince Supermarket, among major banks",
          "On a busy route linking east, west and south",
        ],
      },
      {
        title: "Who we serve",
        items: [
          "Young people aged 12 to 30",
          "Apprentices and unemployed young adults",
          "Students from homes without enough food",
          "Street-connected and displaced youth",
        ],
      },
      {
        title: "What happens each week",
        items: [
          "Welcome and registration",
          "A hot meal and a drink",
          "A short word of hope, 5 to 10 minutes",
          "Prayer and counselling for anyone who wants it",
          "A referral desk for school, skills and church programmes",
        ],
      },
      {
        title: "How we stay accountable",
        items: [
          "Every young person is registered once and counted each week",
          "We track meals served, returning youth and cost per meal",
          "Partners receive monthly impact reports",
          "Photos are taken with care and consent, never to shame",
        ],
      },
      {
        title: "Our growth goals",
        items: [
          "First 3 months: 50 to 100 young people a week",
          "3 to 9 months: 150 to 300 young people a week",
          "9 to 24 months: more feeding days and points, plus skills and mentoring",
        ],
      },
      {
        title: "For companies and banks",
        items: [
          "Meal sponsor, drink sponsor, bulk supply partner or flagship partner",
          "Visible, real impact in the heart of Akute's commercial hub",
          "Clear data for CSR and ESG reporting",
          "Staff volunteer days on request",
        ],
      },
    ],
    quote:
      "We do not feed people to convert them; we feed people because love is our doctrine.",
    scripture: {
      text: "He that hath pity upon the poor lendeth unto the LORD; and that which he hath given will he pay him again.",
      reference: "Proverbs 19:17",
    },
    blessing:
      "When you feed others, you lend to the Lord. We pray He meets every need in your home and keeps your table full.",
    testimonies: [
      {
        quote:
          "Some days I had nothing to eat. Now I know every week there is food, and people who ask how I am doing.",
        name: "A young person in Akute",
        sample: true,
      },
    ],
  },
};
