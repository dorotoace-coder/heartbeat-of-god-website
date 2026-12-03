/** Original lightweight vector mascot: a hand supporting an opening Bible. */
export default function HBible() {
  return <svg aria-hidden="true" viewBox="0 0 48 48" className="h-bible h-9 w-9" fill="none">
    <path d="M9 34c5 0 7 4 12 4h10c3 0 4-4 1-5l-7-1M9 34l-3 7m5-11 7 4" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    <g className="h-bible-pages" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
      <path d="M24 12c-5-5-11-5-18-3v20c7-2 13-2 18 2V12Z" fill="#eadcff" />
      <path d="M24 12c5-5 11-5 18-3v20c-7-2-13-2-18 2V12Z" fill="#fff" />
      <path d="M32 14v10m-4-6h8M24 12v19" strokeLinecap="round" />
    </g>
  </svg>;
}
