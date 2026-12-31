/** The logbook, closed, next to the radio. A dot tells that there is a new page. */
export default function BookButton({ fresh, name, onOpen }: { fresh: boolean; name: string; onOpen: () => void }) {
  return (
    <button type="button" className="book-btn" onClick={onOpen} aria-label={`Open the logbook of ${name}${fresh ? ", there is a new page" : ""}`} title="Logbook">
      <svg viewBox="0 0 30 34" shapeRendering="crispEdges" aria-hidden="true">
        <path fill="#0f1116" d="M3 1h24v1h1v31H3v-1H2v-1H1V3h1V2h1z" />
        <path fill="#8a4a22" d="M3 2h24v25H3z" />
        <path fill="#6b3415" d="M3 2h4v25H3z" />
        <path fill="#a86233" d="M8 2h19v1H8z" />
        <path fill="#fbf6e8" d="M4 28h23v3H4z" />
        <path fill="#cfc4a6" d="M4 29h23v1H4z" />
        <path fill="#ffc93c" d="M10 6h14v1H10zM10 22h14v1H10zM10 7h1v15h-1zM23 7h1v15h-1z" />
        <path fill="#ffc93c" d="M16 8h2v4h1v1h2v1h1v2h-4v3h1v1h1v1h-6v-1h1v-1h1v-3h-4v-2h1v-1h2v-1h1z" />
        <path fill="#c8372d" d="M20 28h3v5h-1v-1h-1v1h-1z" />
      </svg>
      {fresh && <i />}
    </button>
  );
}
