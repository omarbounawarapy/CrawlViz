import { getTheme } from "../../theme";
import { createComponentStyles } from "../../theme/components";

const theme = getTheme();
const S = createComponentStyles(theme);

// One term and its value; a run of Rows sits inside a <dl>.
export default function Row({ label, value, mono = true }) {
  return (
    <div style={S.nodeDetailRow}>
      <dt style={S.nodeDetailKey}>{label}</dt>
      <dd
        style={{
          ...S.nodeDetailVal,
          margin: 0,
          maxWidth: "220px",
          fontFamily: mono ? theme.typography.fontMono : theme.typography.fontDisplay,
        }}
      >
        {value ?? "—"}
      </dd>
    </div>
  );
}
