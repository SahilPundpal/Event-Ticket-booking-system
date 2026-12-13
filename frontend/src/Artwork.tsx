import { useId } from 'react';

function motif(category: string) {
  if (/music|jazz|concert|festival/i.test(category)) return 'vinyl';
  if (/tech|code|digital/i.test(category)) return 'cube';
  if (/sport|cricket|run/i.test(category)) return 'ball';
  if (/comedy|stand.up/i.test(category)) return 'mic';
  if (/workshop|craft|pottery/i.test(category)) return 'vase';
  if (/theat|drama|dance/i.test(category)) return 'stage';
  return 'ticket';
}

const palette = {
  vinyl: ['#3d1779', '#e751ae', '#ffc4a9'],
  cube: ['#091769', '#2069ed', '#45eafa'],
  ball: ['#07545c', '#49bb7e', '#e6fd7e'],
  mic: ['#b12d41', '#ff8151', '#ffde75'],
  vase: ['#94374b', '#de765e', '#fde5aa'],
  stage: ['#440d53', '#b62359', '#ffbe7d'],
  ticket: ['#371395', '#8054ed', '#91efdc'],
};

function Illustration({ kind }: { kind: keyof typeof palette }) {
  switch (kind) {
    case 'vinyl':
      return (
        <g transform="rotate(-24 272 112)">
          <path d="M100 215V57l169-29 27 187" fill="#ff906f" />
          <path d="M100 215V79l170-28v113" fill="#ffc3bf" />
          <circle cx="278" cy="116" r="102" fill="#191542" />
          {Array.from({ length: 12 }, (_, i) => (
            <circle
              key={i}
              cx="278"
              cy="116"
              r={42 + i * 5}
              fill="none"
              stroke="#bb8aff"
              opacity=".42"
            />
          ))}
          <path
            d="M278 116L218 36Q253 13 282 15L278 116 340 194Q313 216 278 217"
            fill="#f1cbff"
            opacity=".23"
          />
          <circle cx="278" cy="116" r="36" fill="#ff668b" />
          <circle cx="278" cy="116" r="18" fill="#ffd578" />
          <circle cx="278" cy="116" r="6" fill="#20134d" />
          <path
            d="M103 113V47l56-2v53"
            fill="none"
            stroke="#2d104c"
            strokeWidth="10"
          />
          <g fill="#2d104c">
            <ellipse cx="92" cy="111" rx="16" ry="11" />
            <ellipse cx="148" cy="98" rx="16" ry="11" />
          </g>
        </g>
      );
    case 'cube':
      return (
        <g>
          {[0, 1, 2].map((i) => (
            <g key={i} transform={`translate(0 ${95 - 44 * i})`}>
              <path
                d="M135 56L234 8l99 48v23l-99 49-99-49"
                fill="#121465"
                stroke="#83eaff"
                strokeWidth="2"
              />
              <path d="M234 104l99-48v23l-99 49" fill="#635dff" />
              <path
                d="M135 56L234 8l99 48-99 48z"
                fill={i === 2 ? '#66f0fa' : '#4631e8'}
                stroke="#86ffff"
                strokeWidth="2"
              />
            </g>
          ))}
          <path d="M192 63l42-21 42 21-42 20z" fill="#2160ed" />
          <path
            d="M234 42v23l-42-2M62 169l54-28m207-102 53-26m-40 170 50-24"
            stroke="white"
            strokeWidth="3"
          />
        </g>
      );
    case 'ball':
      return (
        <g transform="rotate(32 245 110)">
          <rect x="156" y="-35" width="20" height="100" rx="8" fill="#1d3851" />
          <rect x="135" y="24" width="62" height="199" rx="16" fill="#fff0c7" />
          <path d="M146 30h40v80l-20-10-20 10z" fill="#203754" />
          <path d="M146 55l40 20v12l-40-20" fill="#e6fd7e" />
          <circle cx="287" cy="101" r="65" fill="#b52b4c" />
          <circle cx="282" cy="96" r="60" fill="#f8484d" />
          <path
            d="M280 36q-40 72 10 129"
            fill="none"
            stroke="#fff0b4"
            strokeWidth="5"
          />
          <path
            d="M268 37q-40 72 11 128M290 38q-40 72 10 124"
            fill="none"
            stroke="white"
            strokeWidth="3"
            strokeDasharray="3 4"
          />
        </g>
      );
    case 'mic':
      return (
        <g transform="rotate(24 225 105)" stroke="#301536" strokeWidth="5">
          <path d="M227 120v128" strokeWidth="13" />
          <rect x="180" y="15" width="94" height="125" rx="47" fill="#fff4c5" />
          <path
            d="M163 79v15a64 64 0 00128 0V79"
            strokeWidth="11"
            fill="none"
            strokeLinecap="round"
          />
          {[47, 62, 77, 92].map((y) => (
            <path
              key={y}
              d={`M191 ${y}h23m26 0h23`}
              strokeLinecap="round"
              strokeWidth="7"
            />
          ))}
          <rect x="217" y="110" width="20" height="18" rx="9" fill="#fa7058" />
        </g>
      );
    case 'vase':
      return (
        <g>
          <g fill="#193f42">
            <path d="M222 110Q105 117 90 47q83-4 132 63M232 135Q213 35 301 5q12 61-69 130M200 23q-5 77 40 110Q246 42 200 23M249 117q63-79 119-67-23 47-119 67" />
          </g>
          <path
            d="M188 90h92q-17 26 14 52t-1 66H160q-24-33 16-61t12-57"
            fill="#ffe9b7"
          />
          <path
            d="M190 106h85M184 141h110M159 178h149"
            stroke="#c74039"
            strokeWidth="11"
          />
        </g>
      );
    case 'stage':
      return (
        <g>
          <path d="M67 210V0h270q-22 88-131 113l14 97" fill="#6c0e45" />
          <path d="M37 0h224Q229 85 104 122l13 88H37" fill="#aa194e" />
          <path
            d="M120 175q77-24 66-108 82 65 150 7-1 117-92 122-38 0-68-46"
            fill="#ffe7b7"
            transform="rotate(-14 250 112)"
          />
          <path
            d="M196 127q14-27 41-14-12 23-41 14M270 104q13-24 38-21-3 22-38 21M229 151q27-4 66-28-2 51-66 28"
            fill="#681535"
          />
        </g>
      );
    case 'ticket':
      return (
        <g transform="rotate(-21 227 109)">
          <path
            d="M112 51h218v36a20 20 0 000 40v38H112v-38a20 20 0 000-40z"
            fill="#ffeaac"
          />
          <path
            d="M263 51v114"
            stroke="#391768"
            strokeWidth="6"
            strokeDasharray="6 5"
          />
          <path
            d="M194 69l12 24 28 5-21 20 4 28-23-13-25 13 5-28-22-20 30-5z"
            fill="#6535ed"
          />
        </g>
      );
  }
}

export function Artwork({ category }: { category: string }) {
  const id = useId();
  const kind = motif(category);
  const [a, b, c] = palette[kind];
  return (
    <svg
      className="artwork"
      aria-hidden="true"
      viewBox="0 0 400 210"
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <linearGradient id={id} x2="1" y2="0.75">
          <stop stopColor={a} />
          <stop offset="1" stopColor={b} />
        </linearGradient>
      </defs>
      <rect width="400" height="210" fill={`url(#${id})`} />
      <circle cx="260" cy="136" r="131" fill={c} opacity=".71" />
      <path d="M-10 213Q10 61 181 148T420 63v173H-10" fill={a} opacity=".7" />
      <g stroke={c} fill="none" opacity=".53">
        {Array.from({ length: 9 }, (_, i) => (
          <ellipse
            key={i}
            transform={`rotate(${-24 + i * 2} 201 115)`}
            cx="201"
            cy="115"
            rx={245 - i * 2}
            ry={47 + i * 5}
          />
        ))}
      </g>
      <Illustration kind={kind} />
      <path
        fill="#fff6c8"
        d="M114 41q1 15 15 16-14 2-15 17-2-15-15-17 13-1 15-16M352 102q3 18 18 19-15 2-18 21-1-19-19-21 18-1 19-19M72 145q2 9 11 11-9 1-11 11-2-10-11-11 9-2 11-11"
      />
    </svg>
  );
}
