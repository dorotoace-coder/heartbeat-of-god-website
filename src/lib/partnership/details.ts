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
  /** Optional vision journey. Images are artist's impressions, not photos. */
  vision?: { src: string; alt: string; caption: string }[];
}

export const areaDetails: Record<PartnershipArea, AreaDetail> = {
  clt: {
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
        alt: "Church leaders cutting a red ribbon at the entrance of the new HBG building",
        caption: "Opening day: the doors open to the city.",
      },
    ],
  },
  "hbg-tv": {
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
    intro:
      "Feed the Future serves vulnerable families with food and care, with dignity, structure and follow-up.",
    supports: [
      "Food for families in need",
      "Welfare support and approved community-care activities",
      "Follow-up so families are known, not just fed",
    ],
    scripture: {
      text: "He that hath pity upon the poor lendeth unto the LORD; and that which he hath given will he pay him again.",
      reference: "Proverbs 19:17",
    },
    blessing:
      "When you feed others, you lend to the Lord. We pray He meets every need in your home and keeps your table full.",
    testimonies: [
      {
        quote:
          "When we had nothing in the house, Feed the Future made sure my children ate. They also checked on us after.",
        name: "A mother supported by Feed the Future",
        sample: true,
      },
    ],
  },
};
