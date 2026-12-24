import { useState } from "react";

import { THEME_CHOICES, chooseTheme, getThemeChoice, type ThemeChoice } from "../shared/theme";
import { Select } from "../shared/ui";
import styles from "./ThemeSelect.module.css";

const LABELS: Readonly<Record<ThemeChoice, string>> = { light: "Light", dark: "Dark", system: "System" };

/** The colour theme, remembered in this browser. */
export default function ThemeSelect() {
  const [choice, setChoice] = useState<ThemeChoice>(getThemeChoice);
  return (
    <div className={styles.theme}>
      <Select
        aria-label="Theme"
        value={choice}
        onChange={(event) => {
          const chosen = THEME_CHOICES.find((name) => name === event.target.value);
          if (!chosen) return;
          chooseTheme(chosen);
          setChoice(chosen);
        }}
      >
        {THEME_CHOICES.map((name) => (
          <option key={name} value={name}>
            {LABELS[name]}
          </option>
        ))}
      </Select>
    </div>
  );
}
