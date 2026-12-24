// The pencil doodle in the login page's teal card, under "Options, never verdicts": a couple
// talking over a laptop at a small table. Teal = Partner A, peach = Partner B, as in the
// other doodles; token colours, so light and dark both work. Decorative only.
const PEN = { fill: "none", strokeWidth: 2.2, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const THIN = { ...PEN, strokeWidth: 1.3 } as const;
const HEART = "M0 9C0 9 -10 3 -10 -4C-10 -8 -7 -10 -4.5 -10C-2.5 -10 -.6 -9 0 -7C.6 -9 2.5 -10 4.5 -10C7 -10 10 -8 10 -4C10 3 0 9 0 9Z";

export function CoupleDoodle({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 420 226" className={className}>
      {/* The hand-drawn wobble */}
      <filter id="pencil" x="-5%" y="-5%" width="110%" height="110%">
        <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="3" seed="4" />
        <feDisplacementMap in="SourceGraphic" scale="3.2" xChannelSelector="R" yChannelSelector="G" />
      </filter>
      <g filter="url(#pencil)">
        {/* What they say: his dots, her heart */}
        <path {...PEN} className="fill-surface stroke-a" d="M52 12H92C101 12 107 18 107 26C107 34 101 40 92 40H88L98 52L76 40H52C43 40 37 34 37 26C37 18 43 12 52 12Z" />
        <path {...PEN} className="stroke-a" strokeWidth={4} d="M58 26H58.1M72 26H72.1M86 26H86.1" />
        <path {...PEN} className="fill-surface stroke-b" d="M328 12H368C377 12 383 18 383 26C383 34 377 40 368 40H344L322 52L332 40H328C319 40 313 34 313 26C313 18 319 12 328 12Z" />
        <path {...THIN} className="fill-b stroke-b" transform="translate(348 27) scale(.85)" d={HEART} />

        {/* Hearts drifting up between them */}
        <path {...PEN} className="fill-b-soft stroke-b" transform="translate(210 62) scale(1.25)" d={HEART} />
        <path {...THIN} className="fill-ai-soft stroke-ai" transform="translate(232 32) rotate(14) scale(.75)" d={HEART} />
        <path {...THIN} className="stroke-b" transform="translate(190 24) rotate(-14) scale(.5)" d={HEART} />

        {/* Partner A: messy hair, teal jumper */}
        <path {...PEN} className="fill-a stroke-a-ink" fillOpacity={0.35} d="M92 176C91 146 100 126 126 122H146C168 126 176 146 178 176Z" />
        <path {...THIN} className="stroke-a-ink" strokeOpacity={0.6} d="M101 160L111 148M103 171L121 150M114 171L128 155M127 171L137 160" />
        <path {...PEN} className="fill-surface stroke-a-ink" d="M128 112V123C133 129 141 129 146 123V112" />
        <circle {...PEN} className="fill-surface stroke-a-ink" cx="138" cy="90" r="27" />
        <path {...PEN} className="fill-a stroke-a-ink" fillOpacity={0.75} d="M112 92C106 76 112 62 124 60C130 52 144 52 150 58C160 58 168 68 164 80C158 78 154 75 152 71C146 77 132 79 122 76C121 82 118 88 112 92Z" />
        <path {...THIN} className="stroke-surface" strokeOpacity={0.8} d="M121 68C127 63 133 61 139 62M144 63C149 63 153 65 156 69" />
        <path {...PEN} className="stroke-ink" d="M139 90C141 87 144 87 146 90M153 90C155 87 158 87 159 90" />
        <path {...PEN} className="stroke-ink" strokeWidth={1.8} d="M144 101C147 105 153 105 156 100" />
        <path {...THIN} className="stroke-b" d="M133 98L136 95M137 99L140 96" />

        {/* Partner B: long hair, peach top */}
        <path {...PEN} className="fill-b stroke-b-ink" fillOpacity={0.65} d="M282 58C300 54 316 68 316 90C316 112 326 124 322 146C314 152 302 150 296 146H270C262 142 262 128 264 112C254 88 262 62 282 58Z" />
        <path {...PEN} className="fill-b-soft stroke-b-ink" d="M242 176C244 148 252 128 274 123H294C318 127 328 146 329 176Z" />
        <path {...THIN} className="stroke-b" d="M318 160L308 148M316 171L298 150M305 171L291 155M292 171L282 160" />
        <path {...PEN} className="fill-surface stroke-b-ink" d="M274 112V123C279 129 287 129 292 123V112" />
        <circle {...PEN} className="fill-surface stroke-b-ink" cx="282" cy="90" r="27" />
        <path {...PEN} className="fill-b stroke-b-ink" fillOpacity={0.75} d="M256 84C256 66 270 58 284 59C302 60 312 74 311 94C310 104 312 112 316 120C306 118 301 108 301 96C300 88 296 80 288 73C280 80 268 84 256 84Z" />
        <path {...THIN} className="stroke-b-ink" strokeOpacity={0.7} d="M290 66C299 71 304 80 305 91M309 126C313 131 314 137 313 143M303 128C306 133 307 138 306 143" />
        <path {...PEN} className="stroke-ink" d="M261 91C262 88 265 88 267 91M274 91C276 88 279 88 281 91" />
        <path {...PEN} className="stroke-ink" strokeWidth={1.8} d="M264 101C267 106 273 106 276 101" />
        <path {...THIN} className="stroke-b" d="M280 99L283 96M284 100L287 97" />

        {/* Table with a kantha-stitched cloth */}
        <path {...PEN} className="fill-surface stroke-ink-2" d="M58 174H362L372 204C358 212 348 200 334 207C320 214 308 201 292 207C276 214 264 201 248 207C232 214 222 201 206 207C190 214 178 201 162 207C146 214 136 201 120 207C104 213 92 201 78 207C68 211 56 210 48 204Z" />
        <path {...THIN} className="stroke-b" strokeDasharray="6 6" d="M60 190C120 195 300 195 361 190" />
        <path {...PEN} className="stroke-ink-2" d="M84 210L80 222M336 210L340 222" />

        {/* The laptop, open between them */}
        <path {...PEN} className="fill-ai-soft stroke-ai-ink" d="M184 130C184 127 186 125 189 125H231C234 125 236 127 236 130V163H184Z" />
        <path {...THIN} className="fill-ai stroke-ai" transform="translate(210 145) scale(.7)" d={HEART} />
        <path {...PEN} className="fill-surface stroke-ai-ink" d="M174 164H246L250 171H170Z" />

        {/* Arms resting on the table, reaching towards each other */}
        <path {...PEN} className="stroke-a-ink" strokeWidth={15} d="M112 150C114 164 126 169 154 169" />
        <path {...PEN} className="stroke-a" strokeWidth={11} d="M112 150C114 164 126 169 154 169" />
        <circle {...PEN} className="fill-surface stroke-a-ink" cx="161" cy="169" r="7" />
        <path {...PEN} className="stroke-b-ink" strokeWidth={15} d="M308 150C306 164 294 169 266 169" />
        <path {...PEN} className="stroke-b-soft" strokeWidth={11} d="M308 150C306 164 294 169 266 169" />
        <circle {...PEN} className="fill-surface stroke-b-ink" cx="259" cy="169" r="7" />

        {/* Two cups of cha */}
        <path {...PEN} className="fill-a-soft stroke-a-ink" d="M66 154H86V166C86 171 83 174 78 174H74C69 174 66 171 66 166ZM66 158C58 157 58 168 66 167" />
        <path {...THIN} className="stroke-ink-3" d="M73 148C70 144 76 141 73 136M80 148C77 144 83 141 80 136" />
        <path {...PEN} className="fill-b-soft stroke-b-ink" d="M336 154H356V166C356 171 353 174 348 174H344C339 174 336 171 336 166ZM356 158C364 157 364 168 356 167" />
        <path {...THIN} className="stroke-ink-3" d="M343 148C340 144 346 141 343 136M350 148C347 144 353 141 350 136" />
      </g>
    </svg>
  );
}
