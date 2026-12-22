import { FILLS } from "./strategyFills";

/** The hatch patterns the bars refer to; drawn once beside them. */
export default function FillDefs() {
  return (
    <svg width="0" height="0" aria-hidden="true" focusable="false" style={{ position: "absolute" }}>
      <defs>
        {FILLS.filter((f) => f.hatch).map((f) => (
          <pattern
            key={f.id}
            id={f.id}
            width="4"
            height="4"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="4" height="4" fill="var(--color-sheet)" />
            <rect width="2" height="4" fill={f.color} />
          </pattern>
        ))}
      </defs>
    </svg>
  );
}
