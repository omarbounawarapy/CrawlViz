import { useEffect, useRef } from "react";
import { Button } from "../../shared/ui";
import { SettingsEditor } from "../config";
import styles from "./LiveSettingsDrawer.module.css";
import { liveSettingsMessages as copy } from "./messages";
import { useLiveSettings } from "./useLiveSettings";

export interface LiveSettingsDrawerProps {
  onClose: () => void;
}

/** The panel beside the graph that changes the running crawl, for this run only or for good. */
export function LiveSettingsDrawer({ onClose }: LiveSettingsDrawerProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const settings = useLiveSettings();
  useEffect(() => {
    // Closing gives the focus back to what opened the panel.
    const opener = document.activeElement;
    heading.current?.focus();
    return () => {
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, []);

  let body;
  if (settings.error) {
    body = (
      <div role="alert">
        <p>{copy.loadFailed(settings.error.message)}</p>
        <Button onClick={settings.refetch}>{copy.retry}</Button>
      </div>
    );
  } else if (!settings.loaded) {
    body = <p role="status">{copy.loading}</p>;
  } else if (!settings.form) {
    body = <p>{copy.notRunning}</p>;
  } else {
    body = (
      <SettingsEditor
        fields={settings.form.fields}
        draft={settings.form.draft}
        defaults={settings.form.defaults}
        saved={settings.form.current}
        onChange={settings.change}
        errors={settings.fieldErrors}
        changedWords={copy.changedWords}
        showAdvanced
      />
    );
  }

  return (
    <aside aria-labelledby="live-settings-title" className={styles.drawer}>
      <header className={styles.header}>
        <h2 id="live-settings-title" ref={heading} tabIndex={-1} className={styles.title}>
          {copy.title}
        </h2>
        <Button onClick={onClose}>{copy.close}</Button>
      </header>
      <div className={styles.body}>
        <p className={styles.lead}>{copy.lead}</p>
        {body}
      </div>
      {settings.form && (
        <footer className={styles.footer}>
          <p role="status" className={styles.notice} data-failed={settings.notice?.failed}>
            {settings.notice?.text}
          </p>
          <div className={styles.actions}>
            <Button variant="primary" disabled={!settings.canApply} onClick={() => void settings.apply(false)}>
              {copy.thisRun}
            </Button>
            <Button disabled={!settings.canApply} onClick={() => void settings.apply(true)}>
              {copy.allRuns}
            </Button>
          </div>
        </footer>
      )}
    </aside>
  );
}
