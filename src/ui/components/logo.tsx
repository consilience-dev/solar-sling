import { useId } from 'preact/hooks';

/** The "SOLAR SLING" sign: neon lettering, a saucer, and the orbit it is slung around. */
export function Logo() {
  const id = useId();
  const url = (name: string) => `url(#${id}${name})`;
  return (
    <svg class="logo" viewBox="0 0 760 270" role="img" aria-label="Solar Sling">
      <defs>
        <linearGradient id={`${id}warm`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#fff3c9" />
          <stop offset="0.5" stop-color="#ffc65c" />
          <stop offset="1" stop-color="#ff7a5c" />
        </linearGradient>
        <linearGradient id={`${id}cool`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#ffffff" />
          <stop offset="0.55" stop-color="#8af1ff" />
          <stop offset="1" stop-color="#8f8cff" />
        </linearGradient>
        <linearGradient id={`${id}swoosh`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#ff5cf0" stop-opacity="0" />
          <stop offset="0.35" stop-color="#ff5cf0" />
          <stop offset="1" stop-color="#8af1ff" />
        </linearGradient>
        <filter id={`${id}glow`} x="-20%" y="-40%" width="140%" height="180%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
      </defs>

      {/* Orbit: passes behind the words, then sweeps under them and up to the saucer. */}
      <g fill="none" stroke-linecap="round">
        <path
          d="M60 176C-10 116 180 44 392 40"
          stroke={url('swoosh')}
          stroke-width="3"
          opacity="0.55"
        />
        <g id={`${id}path`}>
          <path
            d="M46 168C60 262 520 276 676 84"
            stroke={url('swoosh')}
            stroke-width="14"
            opacity="0.5"
            filter={url('glow')}
          />
          <path d="M46 168C60 262 520 276 676 84" stroke={url('swoosh')} stroke-width="5" />
        </g>
      </g>

      <g class="logo-words" text-anchor="middle">
        <g filter={url('glow')} opacity="0.75">
          <text x="368" y="118" textLength="480" fill="#ff8a4c">
            SOLAR
          </text>
          <text x="368" y="216" textLength="480" fill="#4fc4ff">
            SLING
          </text>
        </g>
        <g stroke="#0b0a24" stroke-width="9" stroke-linejoin="round" paint-order="stroke">
          <text x="368" y="118" textLength="480" fill={url('warm')}>
            SOLAR
          </text>
          <text x="368" y="216" textLength="480" fill={url('cool')}>
            SLING
          </text>
        </g>
      </g>

      {/* Saucer, leaning into the turn. */}
      <g transform="translate(686 62) rotate(-24)">
        <ellipse
          cx="0"
          cy="12"
          rx="50"
          ry="14"
          fill="#6ff2ff"
          opacity="0.55"
          filter={url('glow')}
        />
        <path
          d="M-23 -3C-23 -33 23 -33 23 -3Z"
          fill="#a9f4ff"
          fill-opacity="0.5"
          stroke="#e9fdff"
          stroke-width="2.5"
        />
        <g fill="#8ff0b8">
          <circle cx="-9" cy="-9" r="6.5" />
          <circle cx="9" cy="-9" r="6.5" />
          <circle cx="0" cy="-14" r="7" />
        </g>
        <g fill="#14102c">
          <circle cx="-2.5" cy="-15" r="1.7" />
          <circle cx="2.5" cy="-15" r="1.7" />
        </g>
        <ellipse cx="0" cy="3" rx="50" ry="14" fill="#dfe6f5" />
        <path d="M-50 3A50 14 0 0 0 50 3A50 8 0 0 1 -50 3Z" fill="#7b83b8" />
        <g fill="#ffd35c">
          <circle cx="-33" cy="6" r="3.2" />
          <circle cx="-12" cy="10" r="3.2" />
          <circle cx="12" cy="10" r="3.2" />
          <circle cx="33" cy="6" r="3.2" />
        </g>
      </g>
    </svg>
  );
}
