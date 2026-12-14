import { useEffect, useId, useState, type CSSProperties, type ReactNode } from "react";

import { cn } from "~/lib/utils";

/*
 * The mascot: a fluffy grey-and-white ragdoll in headphones, drawn as one SVG so every part can move
 * on its own. Movement lives in app.css under "Mascot", keyed on data-mood.
 */

const INK = "var(--ink)";
const WHITE = "#fffaf5";
const COAT = "#dccfc6";
const GREY = "#9a91a0";
const GREY_DARK = "#766c7e";
const PINK = "#ff9aa5";

export type CatMood =
  /** Sits, blinks and flicks its tail. */
  | "idle"
  /** Says hi with one paw. */
  | "wave"
  /** Taps its chin and looks around for the answer. */
  | "thinking"
  /** Jumps with both paws in the air. */
  | "celebrate"
  /** Holds its headphones and nods along, eyes shut. */
  | "groove"
  /** Paws on cheeks: time is running out. */
  | "panic"
  /** Droopy ears. */
  | "sad"
  | "sleep"
  /** Reaches out to the right and scratches a record. */
  | "dj";

type Eyes = "open" | "happy" | "closed" | "wide" | "sad";
type Mouth = "smile" | "open" | "gasp" | "frown";

const faces: Record<CatMood, { eyes: Eyes; mouth: Mouth }> = {
  idle: { eyes: "open", mouth: "smile" },
  wave: { eyes: "open", mouth: "open" },
  thinking: { eyes: "open", mouth: "smile" },
  celebrate: { eyes: "happy", mouth: "open" },
  groove: { eyes: "closed", mouth: "smile" },
  panic: { eyes: "wide", mouth: "gasp" },
  sad: { eyes: "sad", mouth: "frown" },
  sleep: { eyes: "closed", mouth: "smile" },
  dj: { eyes: "happy", mouth: "smile" },
};

const HEAD =
  "M92 43 Q120 35 148 43 C176 50 193 72 195 98 Q199 105 208 110 Q201 114 198 118 Q201 125 206 131 Q197 132 191 133 Q191 140 190 147 Q181 146 174 143 Q150 158 120 158 Q90 158 66 143 Q59 146 50 147 Q49 140 49 133 Q43 132 34 131 Q39 125 42 118 Q39 114 32 110 Q41 105 45 98 C47 72 64 50 92 43 Z";

const MASK =
  "M20 20 H220 V96 Q206 96 198 104 Q188 120 168 121 Q146 122 137 108 Q128 88 120 62 Q112 88 103 108 Q94 122 72 121 Q52 120 42 104 Q34 96 20 96 Z";

/** The right half of the cat. --flip lets sideways motion go the same way on both halves. */
function Mirrored({ children }: { children: ReactNode }) {
  return (
    <g transform="matrix(-1 0 0 1 240 0)" style={{ "--flip": -1 } as CSSProperties}>
      {children}
    </g>
  );
}

function Ear() {
  return (
    <g className="cat-ear">
      <path
        d="M54 86 Q46 42 55 15 Q59 7 67 12 Q91 28 107 50 Z"
        fill={GREY_DARK}
        stroke={INK}
        strokeWidth="5"
        strokeLinejoin="round"
      />
      <path d="M62 66 Q57 42 62 26 Q78 37 91 52 Z" fill={PINK} />
      <path d="M60 70 Q62 54 67 42 Q69 52 74 46 Q76 54 84 52 L92 60 Z" fill={WHITE} />
    </g>
  );
}

function OpenEye({ wide }: { wide?: boolean }) {
  return (
    <g className="cat-blink">
      <ellipse
        cx="86"
        cy="98"
        rx={wide ? 17 : 14.5}
        ry={wide ? 19 : 16.5}
        fill={wide ? "#ffffff" : "#62bdf5"}
        stroke={INK}
        strokeWidth="4.5"
      />
      <g className="cat-pupil">
        <ellipse cx="87" cy="98.5" rx={wide ? 6 : 9} ry={wide ? 7 : 11} fill={INK} />
        <circle cx="90.5" cy="93" r={wide ? 2.5 : 4.2} fill="#ffffff" />
        {wide ? null : <circle cx="83" cy="103" r="2.1" fill="#ffffff" />}
      </g>
    </g>
  );
}

function Eye({ kind }: { kind: Eyes }) {
  const line = { fill: "none", stroke: INK, strokeWidth: 5.5, strokeLinecap: "round" } as const;
  switch (kind) {
    case "happy":
      return <path d="M72 102 Q86 83 100 102" {...line} />;
    case "closed":
      return <path d="M72 96 Q86 109 100 96" {...line} />;
    case "sad":
      return (
        <>
          <OpenEye />
          {/* A heavy eyelid, lower on the outside. */}
          <path d="M67 80 H104 V88 Q86 88 68 101 Z" fill={GREY} />
          <path d="M69 100 Q86 88 102 87" {...line} strokeWidth="4.5" />
        </>
      );
    default:
      return <OpenEye wide={kind === "wide"} />;
  }
}

function MouthShape({ kind }: { kind: Mouth }) {
  const line = { fill: "none", stroke: INK, strokeWidth: 4, strokeLinecap: "round", strokeLinejoin: "round" } as const;
  switch (kind) {
    case "open":
      return (
        <>
          <path d="M104 126 Q120 133 136 126 Q136 149 120 149 Q104 149 104 126 Z" fill="#8a2346" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
          <path d="M111 143 Q120 133 129 143 Q125 147 120 147 Q115 147 111 143 Z" fill={PINK} />
          <path d="M120 121 V128" {...line} />
        </>
      );
    case "gasp":
      return <ellipse cx="120" cy="138" rx="8" ry="10" fill="#8a2346" stroke={INK} strokeWidth="4" />;
    case "frown":
      return <path d="M120 121 V127 M108 137 Q120 125 132 137" {...line} />;
    default:
      return <path d="M120 121 V127 M104 127 Q112 137 120 127 Q128 137 136 127" {...line} />;
  }
}

function Headphones() {
  return (
    <>
      <rect x="45" y="78" width="14" height="46" rx="7" fill={INK} />
      <rect x="26" y="76" width="26" height="50" rx="13" fill="var(--coral)" stroke={INK} strokeWidth="5" />
      <path d="M35 90 V104" stroke="#ffffff" strokeOpacity="0.75" strokeWidth="4.5" strokeLinecap="round" />
    </>
  );
}

function Head({ eyes, mouth, clipId }: { eyes: Eyes; mouth: Mouth; clipId: string }) {
  return (
    <>
      <path d="M41 98 C38 2 202 2 199 98" fill="none" stroke={INK} strokeWidth="18" />
      <path d="M41 98 C38 2 202 2 199 98" fill="none" stroke="var(--coral)" strokeWidth="8.5" />
      <Ear />
      <Mirrored>
        <Ear />
      </Mirrored>

      <clipPath id={clipId}>
        <path d={HEAD} />
      </clipPath>
      <path d={HEAD} fill={WHITE} />
      <g clipPath={`url(#${clipId})`}>
        <path d={MASK} fill={GREY} />
        {/* Darker marbling on the forehead. */}
        <path
          d="M103 36 Q108 52 104 64 M120 34 V50 M137 36 Q132 52 136 64"
          fill="none"
          stroke={GREY_DARK}
          strokeWidth="6"
          strokeLinecap="round"
        />
      </g>
      <path d={HEAD} fill="none" stroke={INK} strokeWidth="5" strokeLinejoin="round" />

      <ellipse cx="68" cy="130" rx="10" ry="6" fill={PINK} fillOpacity="0.75" />
      <ellipse cx="172" cy="130" rx="10" ry="6" fill={PINK} fillOpacity="0.75" />
      <Eye kind={eyes} />
      <Mirrored>
        <Eye kind={eyes} />
      </Mirrored>
      <path
        d="M111 112 Q120 107 129 112 Q127 120 120 122 Q113 120 111 112 Z"
        fill={PINK}
        stroke={INK}
        strokeWidth="3.5"
        strokeLinejoin="round"
      />
      <MouthShape kind={mouth} />
      <Headphones />
      <Mirrored>
        <Headphones />
      </Mirrored>
    </>
  );
}

/**
 * A raised front leg: wide at the shoulder, narrow at the wrist. The outline is left open at the
 * shoulder so the leg grows out of the fur instead of sitting on top of it.
 */
function RaisedLeg({ d, className, children }: { d: string; className?: string; children?: ReactNode }) {
  return (
    <g className={className}>
      <path d={d} fill={WHITE} stroke={INK} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      {children}
    </g>
  );
}

function Toes({ d }: { d: string }) {
  return <path d={d} fill="none" stroke={INK} strokeWidth="3" strokeLinecap="round" />;
}

/** Up in the air, showing its pads. Goes behind the ruff. */
function LegUp() {
  return (
    <RaisedLeg className="cat-arm-left" d="M100 156 Q60 152 33 130 A17 17 0 1 0 18 150 Q42 188 84 206">
      <g fill={PINK}>
        <ellipse cx="18" cy="137" rx="6.5" ry="5.2" />
        <circle cx="8.5" cy="131" r="2.9" />
        <circle cx="15" cy="125" r="2.9" />
        <circle cx="23.5" cy="126" r="2.9" />
      </g>
    </RaisedLeg>
  );
}

function FrontLeg() {
  return (
    <>
      <path
        d="M93 186 Q92 214 87 234 Q83 252 102 252 Q118 252 117 238 V190"
        fill={WHITE}
        stroke={INK}
        strokeWidth="5"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <path d="M97 251 V243 M107 251 V243" stroke={INK} strokeWidth="3" strokeLinecap="round" />
    </>
  );
}

function Body({ mood }: { mood: CatMood }) {
  const leftDown = !["celebrate", "groove", "panic"].includes(mood);
  const rightDown = leftDown && !["wave", "thinking", "dj"].includes(mood);

  return (
    <>
      <path
        className="cat-tail"
        d="M166 246 C196 254 224 238 231 208 Q237 188 229 164 Q225 154 217 147 Q214 157 208 162 Q204 157 199 155 Q194 172 196 186 C196 206 186 216 168 218 Z"
        fill={GREY_DARK}
        stroke={INK}
        strokeWidth="5"
        strokeLinejoin="round"
      />
      <g className="cat-breath">
        <path
          d="M82 140 Q60 166 47 194 Q52 196 56 195 Q48 208 43 221 Q49 223 53 222 Q50 230 52 238 Q54 251 70 251 H170 Q186 251 188 238 Q190 230 187 222 Q191 223 197 221 Q192 208 184 195 Q188 196 193 194 Q180 166 158 140 Z"
          fill={COAT}
          stroke={INK}
          strokeWidth="5"
          strokeLinejoin="round"
        />
        {/* Back paws, and the belly that shows when the front paws are busy. */}
        <path d="M92 250 Q84 206 120 204 Q156 206 148 250 Z" fill={WHITE} />
        <path
          d="M50 244 Q50 232 66 232 Q84 232 84 244 Q84 253 74 253 H60 Q50 253 50 244 Z M156 244 Q156 232 174 232 Q190 232 190 244 Q190 253 180 253 H166 Q156 253 156 244 Z"
          fill={WHITE}
          stroke={INK}
          strokeWidth="5"
        />
        {leftDown ? <FrontLeg /> : null}
        {rightDown ? (
          <Mirrored>
            <FrontLeg />
          </Mirrored>
        ) : null}
        {mood === "celebrate" ? <LegUp /> : null}
        {mood === "celebrate" || mood === "wave" ? (
          <Mirrored>
            <LegUp />
          </Mirrored>
        ) : null}
        {mood === "dj" ? (
          <RaisedLeg className="cat-arm-dj" d="M140 156 Q196 160 226 138 A17 17 0 1 1 238 160 Q204 196 156 206">
            <Toes d="M250 135 L245 140 M256 144 L249 146" />
          </RaisedLeg>
        ) : null}
        {/* The big white ruff. */}
        <path
          d="M74 142 Q66 156 58 166 Q68 169 74 169 Q72 181 70 190 Q82 189 90 185 Q93 198 98 208 Q106 203 111 196 Q115 206 120 214 Q125 206 129 196 Q134 203 142 208 Q147 198 150 185 Q158 189 170 190 Q168 181 166 169 Q172 169 182 166 Q174 156 166 142 Z"
          fill={WHITE}
          stroke={INK}
          strokeWidth="5"
          strokeLinejoin="round"
        />
      </g>
    </>
  );
}

/** Paws that go in front of the face. */
function FrontArms({ mood }: { mood: CatMood }) {
  switch (mood) {
    case "groove":
    case "panic": {
      const leg =
        mood === "groove" ? (
          <RaisedLeg d="M94 200 Q34 200 26 147 A17 17 0 1 1 52 146 Q54 151 58 153">
            {/* Smooths the ruff's side tufts into the leg. */}
            <path d="M60 151 L72 151 L94 161 L91 186 L94 197 L70 194 L48 170 Z" fill={WHITE} />
            <Toes d="M34 121 V128 M43 121 V128" />
          </RaisedLeg>
        ) : (
          <RaisedLeg d="M96 206 Q56 204 53 160 A17 17 0 1 1 79 159 Q82 168 92 172">
            <Toes d="M61 134 V141 M70 134 V141" />
          </RaisedLeg>
        );
      return (
        <>
          {leg}
          <Mirrored>{leg}</Mirrored>
        </>
      );
    }
    case "thinking":
      return (
        <RaisedLeg
          className="cat-arm-chin"
          d="M140 214 Q136 196 135 180 A17 17 0 1 1 157 166 Q184 186 180 208 Q164 226 140 214 Z"
        >
          <Toes d="M132 153 L135 159 M141 149 L143 155" />
        </RaisedLeg>
      );
    default:
      return null;
  }
}

function Note({ className, x, y }: { className?: string; x: number; y: number }) {
  return (
    <g className={cn("cat-note", className)}>
      <g transform={`translate(${x} ${y})`} stroke={INK} strokeWidth="4" strokeLinejoin="round">
        <path d="M8 18 V-6 L24 -10 V13" fill="none" stroke={INK} strokeWidth="11" strokeLinecap="round" />
        <path d="M8 18 V-6 L24 -10 V13" fill="none" stroke="var(--butter)" strokeWidth="5" strokeLinecap="round" />
        <ellipse cx="3" cy="19" rx="7" ry="5.5" fill="var(--butter)" />
        <ellipse cx="19" cy="14" rx="7" ry="5.5" fill="var(--butter)" />
      </g>
    </g>
  );
}

/** Things in the air around the cat. */
function Extras({ mood }: { mood: CatMood }) {
  switch (mood) {
    case "groove":
    case "dj":
      return (
        <>
          <Note x={204} y={40} />
          <Note x={6} y={44} className="cat-note-late" />
        </>
      );
    case "sleep":
      return (
        <g fill="#ffffff" stroke={INK} strokeWidth="7" paintOrder="stroke" strokeLinejoin="round" fontFamily="var(--font-display)">
          <text className="cat-zzz" x="196" y="44" fontSize="26">Z</text>
          <text className="cat-zzz cat-zzz-late" x="218" y="18" fontSize="36">Z</text>
        </g>
      );
    case "panic":
      return (
        <g fill="#8edcec" stroke={INK} strokeWidth="4" strokeLinejoin="round">
          <path className="cat-sweat" d="M214 48 Q225 63 214 69 Q203 63 214 48 Z" />
          <path className="cat-sweat cat-sweat-late" d="M24 40 Q35 55 24 61 Q13 55 24 40 Z" />
        </g>
      );
    default:
      return null;
  }
}

function useClipIds() {
  const id = useId().replace(/\W/g, "");
  return { headId: `cat-head-${id}`, edgeId: `cat-edge-${id}` };
}

const catSizes = {
  md: "h-28",
  lg: "h-40",
  xl: "h-56",
};

/** Lets people pet the cat. Returns a counter that is above zero while it enjoys it. */
function usePetting() {
  const [pets, setPets] = useState(0);

  useEffect(() => {
    if (pets === 0) {
      return;
    }
    const timer = window.setTimeout(() => setPets(0), 900);
    return () => window.clearTimeout(timer);
  }, [pets]);

  return { pets, pet: () => setPets((count) => count + 1) };
}

export function CatMascot({
  mood = "idle",
  size = "md",
  className,
}: {
  mood?: CatMood;
  size?: keyof typeof catSizes;
  className?: string;
}) {
  const { headId } = useClipIds();
  const { pets, pet } = usePetting();
  const face = pets > 0 ? faces.celebrate : faces[mood];

  return (
    <svg
      viewBox="0 0 240 260"
      className={cn("cat block w-auto shrink-0 select-none overflow-visible", catSizes[size], className)}
      style={{ aspectRatio: "240 / 260" }}
      data-mood={mood}
      aria-hidden="true"
      onPointerDown={pet}
    >
      {/* Each key restarts an entrance: a squash when the mood changes, a hop when petted. */}
      <g key={pets} className={pets > 0 ? "cat-hop" : undefined}>
        <g key={mood} className="cat-enter">
          <g className="cat-body">
            <Body mood={mood} />
            <g className="cat-head">
              <Head {...face} clipId={headId} />
              {mood === "groove" || mood === "panic" ? <FrontArms mood={mood} /> : null}
            </g>
            {mood === "thinking" ? <FrontArms mood={mood} /> : null}
          </g>
          <Extras mood={mood} />
        </g>
      </g>
      {pets > 0 ? (
        <path
          key={`heart-${pets}`}
          className="cat-heart"
          d="M120 22 C108 10 98 2 104 -8 C109 -16 118 -13 120 -6 C122 -13 131 -16 136 -8 C142 2 132 10 120 22 Z"
          fill="var(--coral)"
          stroke={INK}
          strokeWidth="4.5"
          strokeLinejoin="round"
        />
      ) : null}
    </svg>
  );
}

function HangingPaw() {
  return (
    <g>
      <path
        d="M52 146 Q52 136 69 136 Q86 136 86 146 V160 Q86 173 69 173 Q52 173 52 160 Z"
        fill={WHITE}
        stroke={INK}
        strokeWidth="5"
      />
      <path d="M63 171 V162 M75 171 V162" stroke={INK} strokeWidth="3" strokeLinecap="round" />
    </g>
  );
}

/**
 * The cat popping up behind an edge, with its paws over it. Put it inside a `relative` box: it sits
 * on that box's top edge. Place and size it with `className` (left/right and width).
 */
export function PeekingCat({
  mood = "idle",
  look,
  className,
  delayMs = 0,
}: {
  mood?: CatMood;
  /** Where the eyes point, -1 (left) to 1 (right). Also makes it look down at what is below. */
  look?: number;
  className?: string;
  delayMs?: number;
}) {
  const { headId, edgeId } = useClipIds();
  const { pets, pet } = usePetting();
  const face = pets > 0 ? faces.celebrate : faces[mood];

  return (
    <svg
      viewBox="0 0 240 176"
      // The edge is at y=152 of 176, so the last 13.6% hangs over it.
      className={cn("cat absolute bottom-full block translate-y-[13.6%] select-none overflow-visible", className)}
      style={
        {
          aspectRatio: "240 / 176",
          "--peek-delay": `${delayMs}ms`,
          ...(look === undefined ? {} : { "--look-x": `${look * 5}px`, "--look-y": "4px" }),
        } as CSSProperties
      }
      data-mood={mood}
      data-looking={look !== undefined}
      aria-hidden="true"
      onPointerDown={pet}
    >
      <clipPath id={edgeId}>
        <rect x="-60" y="-80" width="360" height="232" />
      </clipPath>
      <g clipPath={`url(#${edgeId})`}>
        <g className="cat-peek">
          <g className="cat-head">
            <Head {...face} clipId={headId} />
          </g>
          <Extras mood={mood} />
        </g>
      </g>
      <g className="cat-peek-paws">
        <HangingPaw />
        <Mirrored>
          <HangingPaw />
        </Mirrored>
      </g>
    </svg>
  );
}

/** Just the face, for the record label. Sits still so the record can spin it. */
export function CatFace({ x, y, size }: { x: number; y: number; size: number }) {
  const { headId } = useClipIds();
  return (
    <svg x={x} y={y} width={size} height={size} viewBox="14 -8 212 176">
      <Head {...faces.idle} clipId={headId} />
    </svg>
  );
}
