export function OrbitalBackground() {
  return (
    <svg
      className="orbital-bg"
      viewBox="0 0 1200 800"
      preserveAspectRatio="xMidYMid slice"
      fill="none"
      aria-hidden="true"
    >
      {/* Large concentric orbital arcs */}
      <circle
        cx="520"
        cy="400"
        r="390"
        stroke="currentColor"
        strokeWidth="1"
        opacity="0.6"
      />
      <circle
        cx="520"
        cy="400"
        r="300"
        stroke="currentColor"
        strokeWidth="1"
        strokeDasharray="3 8"
        opacity="0.5"
      />
      <circle
        cx="520"
        cy="400"
        r="500"
        stroke="currentColor"
        strokeWidth="1"
        opacity="0.3"
      />
      <ellipse
        cx="540"
        cy="420"
        rx="560"
        ry="240"
        transform="rotate(-14 540 420)"
        stroke="currentColor"
        strokeWidth="1"
        opacity="0.35"
      />

      {/* Left planet node on orbit */}
      <circle
        cx="195"
        cy="245"
        r="22"
        stroke="currentColor"
        strokeWidth="1.2"
        opacity="0.6"
      />
      <circle cx="195" cy="245" r="4" fill="currentColor" opacity="0.3" />

      {/* Right ringed planet */}
      <g opacity="0.45">
        <circle
          cx="960"
          cy="255"
          r="42"
          stroke="currentColor"
          strokeWidth="1.2"
        />
        <ellipse
          cx="960"
          cy="255"
          rx="68"
          ry="16"
          transform="rotate(-22 960 255)"
          stroke="currentColor"
          strokeWidth="1.2"
        />
        <path
          d="M926 238 C948 242, 972 232, 992 238"
          stroke="currentColor"
          strokeWidth="0.9"
        />
        <path
          d="M922 260 C946 266, 976 254, 998 262"
          stroke="currentColor"
          strokeWidth="0.9"
        />
      </g>

      {/* Bottom-left constellation lines */}
      <g opacity="0.5">
        <polyline
          points="90,560 155,585 170,635 125,675 185,720 255,685"
          stroke="currentColor"
          strokeWidth="1"
        />
        <circle cx="90" cy="560" r="2.8" fill="currentColor" />
        <circle cx="155" cy="585" r="2.8" fill="currentColor" />
        <circle cx="170" cy="635" r="2.8" fill="currentColor" />
        <circle cx="125" cy="675" r="2.8" fill="currentColor" />
        <circle cx="185" cy="720" r="2.8" fill="currentColor" />
        <circle cx="255" cy="685" r="2.8" fill="currentColor" />
      </g>

      {/* Bottom-right radar node */}
      <g opacity="0.35">
        <circle
          cx="1010"
          cy="660"
          r="64"
          stroke="currentColor"
          strokeWidth="1"
        />
        <circle
          cx="1010"
          cy="660"
          r="38"
          stroke="currentColor"
          strokeWidth="1"
        />
        <circle
          cx="1010"
          cy="660"
          r="14"
          stroke="currentColor"
          strokeWidth="1"
        />
      </g>

      {/* Small decorative stars / nodes */}
      <circle cx="710" cy="180" r="2" fill="currentColor" opacity="0.5" />
      <circle cx="340" cy="160" r="1.8" fill="currentColor" opacity="0.45" />
      <circle cx="845" cy="495" r="2" fill="currentColor" opacity="0.4" />
      <line
        x1="690"
        y1="165"
        x2="730"
        y2="195"
        stroke="currentColor"
        strokeWidth="0.9"
        opacity="0.35"
      />
      <line
        x1="275"
        y1="680"
        x2="325"
        y2="660"
        stroke="currentColor"
        strokeWidth="0.9"
        opacity="0.35"
      />
    </svg>
  );
}
