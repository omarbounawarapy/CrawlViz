/** Rows that edit two settings with one control. */
import { getTheme } from "../../theme";
import RangeSlider from "./controls/RangeSlider";
import { getIn } from "./settingsValues";
import { isActive, validateField } from "./settingsFields";
import SettingRow from "./SettingRow";

const theme = getTheme();

// Both cut-offs of a pair on one track; the thumbs cannot cross.
export function RangeRow({ low, high, draft, defaults, saved, onChange, errors, changedWords }) {
  const lv = getIn(draft, low.path);
  const hv = getIn(draft, high.path);
  const percent = low.unit === "%";
  const format = (v) => (percent ? `${Math.round(v)} %` : String(Math.round(v * 100) / 100));
  const err = errors[low.path] ?? errors[high.path] ?? validateField(low, lv) ?? validateField(high, hv);
  const pair = {
    ...low,
    title: `${low.title} and ${high.title.toLowerCase()}`,
    description: percent
      ? `${low.description} ${high.description} Measured against the page's own links: 0 % is its weakest link, 100 % its strongest.`
      : `${low.description} ${high.description}`,
  };
  const reset = () => {
    onChange(low.path, getIn(defaults, low.path));
    onChange(high.path, getIn(defaults, high.path));
  };
  return (
    <SettingRow
      field={pair}
      value={[lv, hv]}
      defaultValue={[getIn(defaults, low.path), getIn(defaults, high.path)]}
      saved={[getIn(saved, low.path), getIn(saved, high.path)]}
      error={err}
      changedWords={changedWords}
      active={isActive(low, draft)}
      onChange={reset}
      control={(labelId, descId) => (
        <RangeSlider
          low={Number(lv)}
          high={Number(hv)}
          min={low.minimum ?? 0}
          max={high.maximum ?? 1}
          step={low.step ?? 0.01}
          format={format}
          invalid={Boolean(err)}
          lowLabel={low.title}
          highLabel={high.title}
          labelledBy={labelId}
          describedBy={descId}
          onChange={(l, h) => {
            if (l !== lv) onChange(low.path, l);
            if (h !== hv) onChange(high.path, h);
          }}
        />
      )}
    />
  );
}

// Two weights that always make 100 %: one slider from pure NLP to pure LLM.
export function SplitRow({ nlp, llm, draft, defaults, saved, onChange, errors, changedWords }) {
  const a = Number(getIn(draft, nlp.path)) || 0;
  const b = Number(getIn(draft, llm.path)) || 0;
  const share = a + b > 0 ? Math.round((b / (a + b)) * 100) : 50;
  const err = errors[nlp.path] ?? errors[llm.path];
  const set = (x) => {
    onChange(nlp.path, 100 - x);
    onChange(llm.path, x);
  };
  const field = {
    ...nlp,
    title: "NLP and LLM share of the priority",
    description:
      "How much a link's priority comes from the cheap NLP score and how much from the LLM's judgement. The two always add up to 100 %.",
  };
  return (
    <SettingRow
      field={field}
      value={[a, b]}
      defaultValue={[getIn(defaults, nlp.path), getIn(defaults, llm.path)]}
      saved={[getIn(saved, nlp.path), getIn(saved, llm.path)]}
      error={err}
      changedWords={changedWords}
      onChange={() => {
        onChange(nlp.path, getIn(defaults, nlp.path));
        onChange(llm.path, getIn(defaults, llm.path));
      }}
      control={(labelId, descId) => (
        <div style={{ width: 250, maxWidth: "100%" }}>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={share}
            style={{ width: "100%" }}
            aria-labelledby={labelId}
            aria-describedby={descId}
            aria-valuetext={`${100 - share} percent NLP, ${share} percent LLM`}
            onChange={(e) => set(Number(e.target.value))}
          />
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              fontSize: 13,
              color: theme.colors.text.secondary,
            }}
          >
            <span>Pure NLP</span>
            <span>Pure LLM</span>
          </div>
          <div
            className="num"
            style={{ fontSize: 13, fontWeight: 600, textAlign: "center", color: theme.colors.text.primary }}
          >
            NLP {100 - share} % · LLM {share} %
          </div>
        </div>
      )}
    />
  );
}
