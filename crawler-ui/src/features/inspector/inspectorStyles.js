/** Styles the annotation panel's tabs share. */
import { getTheme } from "../../theme";
import { createComponentStyles } from "../../theme/components";

const theme = getTheme();
const S = createComponentStyles(theme);

export const subhead = { ...S.sectionCardTitle, fontWeight: 400 };

export const linkBtnStyle = {
  background: "transparent",
  border: "none",
  padding: "3px 0",
  color: theme.colors.accent.blue,
  cursor: "pointer",
  fontFamily: theme.typography.fontMono,
  fontSize: theme.typography.size.xxs,
  width: "100%",
};
