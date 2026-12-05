import { PRODUCT } from "@/core/brand";

/** Brightside Dental's mark (fictional practice): a coral sun rising over a smile. */
export function BrightsideMark({ size = 48, tone = "light", title }: { size?: number; tone?: "light" | "dark"; title?: string }) {
  const smile = tone === "light" ? "#FFF6EC" : "#3A1D3E";
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role={title ? "img" : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <circle cx="32" cy="30" r="14" fill="#F2795B" />
      <g stroke="#F2795B" strokeWidth="3.2" strokeLinecap="round">
        <path d="M32 6v5M13.6 13.6l3.5 3.5M50.4 13.6l-3.5 3.5M6 30h5M53 30h5" />
      </g>
      <path d="M12 40c5.5 9 12.4 13.5 20 13.5S46.5 49 52 40" fill="none" stroke={smile} strokeWidth="5" strokeLinecap="round" />
    </svg>
  );
}

/** Lobby's own mark: a screen with a little sun on it. */
export function LobbyMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect x="2" y="5" width="28" height="19" rx="5" fill="currentColor" />
      <circle cx="16" cy="16" r="4.5" fill="#F2795B" />
      <path d="M11 29h10" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

export function LobbyWordmark() {
  return (
    <span className="wordmark">
      <LobbyMark size={28} />
      <span>{PRODUCT.name}</span>
    </span>
  );
}

/** On every page but the TV itself. */
export function BackToPortfolio() {
  return (
    <nav aria-label="Portfolio">
      <a className="back-pill" href={PRODUCT.portfolioUrl}>
        <span aria-hidden="true">←</span> Back to portfolio
      </a>
    </nav>
  );
}
