/** The closed Tower radio: a walkie-talkie. Its screen turns amber and tells how many messages are new. */
export default function WalkieTalkie({ unread, onOpen }: { unread: number; onOpen: () => void }) {
  const news = unread > 0;
  const count = unread > 9 ? "9+" : String(unread);
  return (
    <button type="button" className={`walkie${news ? " news" : ""}`} onClick={onOpen} aria-label={news ? `Open the Tower radio, ${unread} new message${unread === 1 ? "" : "s"}` : "Open the Tower radio"} title="Tower radio">
      <svg viewBox="0 0 120 206" aria-hidden="true">
        {news && (
          <g className="walkie-waves" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round">
            {[8, 15, 22].map((r) => (
              <path key={r} d={`M${32 - r * 0.7} ${26 - r * 0.7}A${r} ${r} 0 0 1 ${32 + r * 0.7} ${26 - r * 0.7}`} />
            ))}
          </g>
        )}
        <g stroke="#0f1116" strokeWidth="3">
          <rect x="24" y="24" width="15" height="64" rx="6" fill="#2b2f39" />
          <rect x="80" y="60" width="18" height="24" rx="4" fill="#4a4f5c" />
          <rect x="8" y="104" width="10" height="40" rx="4" fill="#c8372d" />
          <rect x="16" y="78" width="92" height="122" rx="13" fill="#2b2f39" />
          <rect className="walkie-screen" x="27" y="96" width="70" height="34" rx="4" />
        </g>
        <rect x="22" y="84" width="80" height="6" rx="3" fill="#4a4f5c" />
        <g className="walkie-text" fill="#0f1116" textAnchor="middle">
          <text x="62" y="111" fontSize="12">
            TOWER
          </text>
          <text x="62" y="124" fontSize="11">
            {news ? `${count} NEW` : "RADIO"}
          </text>
        </g>
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <rect key={i} x="34" y={143 + i * 6} width="56" height="3" rx="1.5" fill="#0f1116" />
        ))}
        {news && (
          <g className="walkie-text">
            <circle cx="104" cy="80" r="12" fill="#c8372d" stroke="#fff" strokeWidth="2.5" />
            <text x="104" y="85" fontSize="13" fill="#fff" textAnchor="middle">
              {count}
            </text>
          </g>
        )}
      </svg>
    </button>
  );
}
