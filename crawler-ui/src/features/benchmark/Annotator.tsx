import { useEffect, useMemo, useRef, useState } from "react";
import { putAuditLabel } from "./api";
import { getTheme } from "../../theme";
import { SectionTitle } from "../common";
import { Button, Chip, Status } from "../../shared/ui";
import AuditScore from "./AuditScore";
import LabelChoice from "./LabelChoice";

const { text, background } = getTheme().colors;

const RUBRIC = [
  ["2", "The ISI Ariana itself, or a page devoted to its programmes, departments or buildings."],
  [
    "1",
    "A degree-granting higher-education institution in Tunisia, the Tunisian system, its ministry, or a list of institutions. Not the target.",
  ],
  ["0", "Everything else. If the excerpt does not make Tunisia clear, 0."],
];

export default function Annotator({ data, annotator }) {
  const [answers, setAnswers] = useState(() =>
    Object.fromEntries(data.items.filter((i) => i.human_label != null).map((i) => [i.id, i.human_label])),
  );
  const [cur, setCur] = useState(0);
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [err, setErr] = useState(null);
  const [rev, setRev] = useState(0);
  const [said, setSaid] = useState("");
  const refs = useRef([]);
  const visible = useMemo(
    () => data.items.map((it, i) => ({ it, i })).filter(({ it }) => !onlyOpen || answers[it.id] === undefined),
    [data.items, answers, onlyOpen],
  );
  const done = Object.keys(answers).length;

  async function answer(id, value) {
    setErr(null);
    const prev = answers[id];
    setAnswers((a) => {
      const n = { ...a };
      if (value === null) delete n[id];
      else n[id] = value;
      return n;
    });
    setSaid(value === null ? `Item ${id} cleared.` : `Item ${id} labelled ${value}.`);
    try {
      await putAuditLabel(id, value, annotator);
      setRev((r) => r + 1);
    } catch (e) {
      setErr(e.message);
      setAnswers((a) => {
        const n = { ...a };
        if (prev === undefined) delete n[id];
        else n[id] = prev;
        return n;
      });
    }
  }

  // Focus the answer buttons of item i: its checked radio, or its first.
  const focusItem = (i) => refs.current[i]?.querySelector('[role="radio"][tabindex="0"]')?.focus();

  // Single-key answers work only while focus is inside the list (WCAG 2.1.4), never in a text box.
  // Arrow keys belong to the radios (they change the answer); Tab moves between items.
  function onKey(e, item) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (["0", "1", "2"].includes(e.key)) {
      e.preventDefault();
      answer(item.id, Number(e.key));
      const next = Math.min(data.items.length - 1, data.items.indexOf(item) + 1);
      setCur(next);
      requestAnimationFrame(() => focusItem(next));
    } else if (e.key === "Backspace") {
      e.preventDefault();
      answer(item.id, null);
    }
  }
  useEffect(() => {
    refs.current[cur]?.scrollIntoView?.({ block: "nearest" });
  }, [cur]);

  return (
    <div>
      <SectionTitle>Rubric</SectionTitle>
      <dl style={{ margin: 0 }}>
        {RUBRIC.map(([k, v]) => (
          <div key={k} style={{ display: "flex", gap: 6, fontSize: 13, margin: "2px 0" }}>
            <dt style={{ fontWeight: 700 }}>{k}</dt>
            <dd style={{ margin: 0 }}>{v}</dd>
          </div>
        ))}
      </dl>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", margin: "16px 0 8px" }}>
        <span className="num" style={{ fontSize: 13 }}>
          {done} of {data.items.length} answered
        </span>
        <Chip pressed={onlyOpen} onClick={() => setOnlyOpen((o) => !o)}>
          Unanswered only
        </Chip>
        <Button
          variant="quiet"
          onClick={() => {
            const n = data.items.findIndex((i) => answers[i.id] === undefined);
            if (n >= 0) {
              setCur(n);
              requestAnimationFrame(() => focusItem(n));
            }
          }}
        >
          Next unanswered
        </Button>
        {err && <Status ok={false}>{err}</Status>}
      </div>
      <p role="status" className="sr-only">
        {said}
      </p>
      <p id="audit-keys" className="sr-only">
        Keys 0, 1 and 2 answer the item in focus and move to the next; Backspace clears.
      </p>
      <ol aria-label="Audit items" aria-describedby="audit-keys" style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {visible.map(({ it, i }) => {
          const value = answers[it.id];
          return (
            <li
              key={it.id}
              ref={(el) => (refs.current[i] = el)}
              aria-current={i === cur ? "true" : undefined}
              style={{
                display: "grid",
                gridTemplateColumns: "2.5rem minmax(0, 1fr)",
                gap: "2px 8px",
                padding: "10px 8px",
                borderBottom: `1px solid ${background.border}`,
                background:
                  i === cur
                    ? "color-mix(in srgb, var(--color-ink) 7%, transparent)"
                    : value !== undefined
                      ? "color-mix(in srgb, var(--color-ink) 2.5%, transparent)"
                      : "transparent",
                borderLeft: `3px solid ${i === cur ? text.primary : "transparent"}`,
              }}
            >
              <span className="num" style={{ color: text.muted, fontSize: 13 }}>
                {it.id}
              </span>
              <div style={{ minWidth: 0 }}>
                <h3 id={`audit-${it.id}`} style={{ fontWeight: 600, fontSize: 14, margin: 0 }}>
                  {it.title}
                </h3>
                <div style={{ fontSize: 13, color: text.secondary, marginTop: 2 }}>{it.excerpt.slice(0, 420)}</div>
                <LabelChoice
                  id={it.id}
                  value={value}
                  onPick={(v) => answer(it.id, v)}
                  onFocus={() => setCur(i)}
                  onKeyDown={(e) => onKey(e, it)}
                />
              </div>
            </li>
          );
        })}
      </ol>
      <SectionTitle>Judge against you</SectionTitle>
      <AuditScore annotator={annotator} refreshKey={rev} />
    </div>
  );
}
