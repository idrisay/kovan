/**
 * The empty detail pane (item 189): a bee on three honeycomb cells — kovan
 * is Turkish for beehive — over what the queue says right now. Drawn like
 * the icons (DESIGN.md › Icons): one stroke, \`currentColor\`, no fill, so it
 * follows every theme and accent without a variant. The bee lands once when
 * the pane appears; reduced motion keeps it still.
 */

export function HiveArt({ size = 112 }: { size?: number }) {
  return (
    <svg
      className="hive-art" width={size} height={size * 13 / 12} viewBox="0 0 120 130"
      fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round"
      aria-hidden="true"
    >
      <path className="hive-cells" d="M60.0 54.0L75.6 63.0L75.6 81.0L60.0 90.0L44.4 81.0L44.4 63.0ZM44.4 81.0L60.0 90.0L60.0 108.0L44.4 117.0L28.8 108.0L28.8 90.0ZM75.6 81.0L91.2 90.0L91.2 108.0L75.6 117.0L60.0 108.0L60.0 90.0Z" />
      <g className="hive-bee" transform="translate(62 54) scale(1.15) translate(-62 -54)">
        <clipPath id="hive-bee-body">
          <ellipse cx="66" cy="44" rx="9.5" ry="6.6" transform="rotate(12 66 44)" />
        </clipPath>
        <path d="M60 31c-2-7-1-14 4-16 5-2 8 4 6 10-1.5 4-5 6-10 6Z" />
        <path d="M64 32c3-6 8-10 13-9 5 1 4 7-1 10-3.5 2-8 1.5-12-1Z" />
        <ellipse cx="66" cy="44" rx="9.5" ry="6.6" transform="rotate(12 66 44)" />
        <g clipPath="url(#hive-bee-body)">
          <path d="M63.4 36c-1.8 4.2-2 9.6-.6 14.6M68.4 36.8c-1.8 4.2-2 9.6-.6 14.6" />
        </g>
        <path d="M75.3 47.4l3.4 1.6" />
        <circle cx="52.5" cy="40.5" r="5.6" />
        <circle cx="51" cy="39.8" r="0.9" fill="currentColor" stroke="none" />
        <path d="M51 35.2c-1.2-3-3-4.6-5-5.2M54.2 35.2c0-3-.8-5-2.2-6.4" />
        <path d="M61.5 50l-1.4 3.2M67 51l.4 3" />
      </g>
    </svg>
  );
}
