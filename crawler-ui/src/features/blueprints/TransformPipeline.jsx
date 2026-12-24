import { getTheme } from "../../theme";
import { Select, TextInput } from "../common";
import { Button } from "../../shared/ui";
import { ALL_TRANSFORMS, TRANSFORMS_WITH_CONFIG } from "./blueprintModel";

const { text } = getTheme().colors;

export default function TransformPipeline({ transforms, onChange }) {
  const add = () => onChange([...transforms, { type: "strip", paramValue: "" }]);
  const rm = (i) => onChange(transforms.filter((_, idx) => idx !== i));
  const upd = (i, patch) => onChange(transforms.map((t, idx) => (idx === i ? { ...t, ...patch } : t)));

  return (
    <div>
      {transforms.map((t, i) => {
        const cfg = TRANSFORMS_WITH_CONFIG[t.type];
        return (
          <div
            key={i}
            role="group"
            aria-label={`Transform ${i + 1}`}
            style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "flex-end", marginBottom: 8 }}
          >
            <label
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 2,
                fontSize: 12,
                color: text.secondary,
                flex: "0 1 150px",
                minWidth: 0,
              }}
            >
              Transform {i + 1}
              <Select
                value={t.type}
                onChange={(e) => {
                  const nc = TRANSFORMS_WITH_CONFIG[e.target.value];
                  upd(i, { type: e.target.value, paramValue: nc ? String(nc.default) : "" });
                }}
              >
                {ALL_TRANSFORMS.map((tr) => (
                  <option key={tr} value={tr}>
                    {tr}
                  </option>
                ))}
              </Select>
            </label>
            {cfg ? (
              <label
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 2,
                  fontSize: 12,
                  color: text.secondary,
                  flex: "1 1 160px",
                  minWidth: 0,
                }}
              >
                {cfg.label}
                <TextInput
                  type={cfg.inputType}
                  value={t.paramValue}
                  onChange={(e) => upd(i, { paramValue: e.target.value })}
                />
              </label>
            ) : (
              <span style={{ fontSize: 13, color: text.muted, flex: "1 1 160px", alignSelf: "center" }}>
                No setting
              </span>
            )}
            <Button variant="quiet" aria-label={`Remove transform ${i + 1}`} onClick={() => rm(i)}>
              Remove
            </Button>
          </div>
        );
      })}
      <Button onClick={add}>Add transform</Button>
    </div>
  );
}
