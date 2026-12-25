/**
 * The shared plate components (ARCH-2: the only import path into `shared/ui`).
 *
 * Each component is a `.tsx` file with a CSS Module beside it that reads the generated
 * tokens (`shared/theme/tokens.css`), so it follows the light and night plates without
 * asking which one is on.
 */
export { Button, type ButtonProps, type ButtonVariant } from "./Button/Button";
export { Checkbox, type CheckboxProps } from "./Checkbox/Checkbox";
export { Chip, type ChipProps } from "./Chip/Chip";
export { classNames } from "./classNames";
export { ConfirmButton, type ConfirmButtonProps } from "./ConfirmButton/ConfirmButton";
export { Field, TextInput, type FieldControlProps, type FieldProps, type TextInputProps } from "./Field/Field";
export { Hint, type HintProps } from "./Hint/Hint";
export { LongList, type LongListProps } from "./LongList/LongList";
export { Grid, Group, type GroupProps } from "./Layout/Layout";
export { MeasureBar, type MeasureBarProps } from "./MeasureBar/MeasureBar";
export { NumberField, type NumberFieldProps } from "./NumberField/NumberField";
export { parseNumberText, type ParsedNumber } from "./NumberField/parseNumberText";
export { Explain, type ExplainProps } from "./Term/Explain";
export { GlossaryProvider, Term, type GlossaryProviderProps, type TermProps } from "./Term/Term";
export type { GlossaryDefinitions } from "./Term/glossaryContext";
export { RangeInput, type RangeInputProps } from "./RangeInput/RangeInput";
export { Select, type SelectProps } from "./Select/Select";
export { StageFailure, type StageFailureProps } from "./StageFailure/StageFailure";
export { Status, type StatusProps } from "./Status/Status";
export { TextArea, type TextAreaProps } from "./TextArea/TextArea";
export { TabPanel, Tabs, type TabPanelProps, type TabsProps } from "./Tabs/Tabs";
