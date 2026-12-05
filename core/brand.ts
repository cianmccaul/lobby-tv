/**
 * The demo customer. Brightside Dental is fictional: its name, logo, colours, copy, reviews and figures were made up
 * for Lobby's demo. Swap this file (and the content defaults in core/content.ts) to brand Lobby for someone else.
 */
export const PRACTICE = {
  name: "Brightside Dental",
  town: "Harbourside",
  /** Where the practice's clock, opening hours and "next free" times are worked out. */
  timeZone: "Europe/Dublin",
} as const;

export const PRODUCT = {
  name: "Lobby",
  tagline: "The waiting-room TV you run from your phone.",
  portfolioUrl: "https://cianmccaul.vercel.app",
  author: "Cian McCaul",
} as const;

/** Brand colours, also used by the QR codes (which must be dark-on-light to scan). */
export const COLOURS = {
  coral: "#F2795B",
  coralDeep: "#B8442A",
  cream: "#FFF6EC",
  plum: "#3A1D3E",
  plumDeep: "#24112A",
  ink: "#2A1630",
} as const;
