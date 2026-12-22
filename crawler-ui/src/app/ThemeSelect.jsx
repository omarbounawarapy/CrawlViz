import { useState } from "react";
import { THEME_CHOICES, chooseTheme, getThemeChoice } from "../shared/theme";
import styles from "./ThemeSelect.module.css";

const LABELS = { light: "Light", dark: "Dark", system: "System" };

/** The colour theme, remembered in this browser. */
export default function ThemeSelect() {
  const [choice, setChoice] = useState(getThemeChoice);
  return (
    <select
      aria-label="Theme"
      className={`${styles.select} shell-theme`}
      value={choice}
      onChange={(event) => {
        chooseTheme(event.target.value);
        setChoice(event.target.value);
      }}
    >
      {THEME_CHOICES.map((name) => (
        <option key={name} value={name}>
          {LABELS[name]}
        </option>
      ))}
    </select>
  );
}
