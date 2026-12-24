import type { KeyboardEvent, ReactNode } from "react";

import styles from "./Tabs.module.css";

export interface TabsProps<Id extends string> {
  /** Ties the tabs to their `TabPanel`. */
  id: string;
  /** What the views have in common; read before the tab's own name. */
  label: string;
  value: Id;
  options: readonly (readonly [id: Id, name: ReactNode])[];
  onChange: (id: Id) => void;
}

const tabId = (tabsId: string, option: string) => `${tabsId}-tab-${option}`;
const panelId = (tabsId: string, option: string) => `${tabsId}-panel-${option}`;
const ARROW_STEPS: Readonly<Record<string, number>> = { ArrowRight: 1, ArrowLeft: -1 };

/** Underline tabs: one idiom for view switches (Form / JSON, Profile / Manual). */
export function Tabs<Id extends string>({ id, label, value, options, onChange }: TabsProps<Id>) {
  const moveFrom = (index: number, event: KeyboardEvent) => {
    const step = ARROW_STEPS[event.key];
    const next = step && options[(index + step + options.length) % options.length];
    if (!next) return;
    event.preventDefault();
    onChange(next[0]);
    document.getElementById(tabId(id, next[0]))?.focus();
  };
  return (
    <div role="tablist" aria-label={label} className={styles.list}>
      {options.map(([option, name], index) => {
        const selected = value === option;
        return (
          <button
            key={option}
            type="button"
            role="tab"
            id={tabId(id, option)}
            aria-selected={selected}
            aria-controls={selected ? panelId(id, option) : undefined}
            tabIndex={selected ? 0 : -1}
            className={styles.tab}
            onClick={() => {
              onChange(option);
            }}
            onKeyDown={(event) => {
              moveFrom(index, event);
            }}
          >
            {name}
          </button>
        );
      })}
    </div>
  );
}

export interface TabPanelProps {
  /** The `id` of the Tabs that control this panel. */
  tabsId: string;
  value: string;
  children: ReactNode;
}

/** The panel a Tabs value controls. */
export function TabPanel({ tabsId, value, children }: TabPanelProps) {
  return (
    <div role="tabpanel" id={panelId(tabsId, value)} aria-labelledby={tabId(tabsId, value)}>
      {children}
    </div>
  );
}
