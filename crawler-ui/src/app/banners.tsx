/** The strips under the top rule. */
import { Button, classNames } from "../shared/ui";
import styles from "./Banners.module.css";
import { appMessages } from "./messages";

const START_BACKEND = "uv run crawlviz-api";

export function BackendDownBanner() {
  const copy = appMessages.backendDown;
  return (
    <div role="alert" className={classNames(styles.banner, styles.failure)}>
      <span>
        {copy.before} <code>{START_BACKEND}</code> {copy.after}
      </span>
      <Button
        onClick={() => {
          window.location.reload();
        }}
      >
        {copy.retry}
      </Button>
    </div>
  );
}

export function SampleBanner() {
  return (
    <div role="status" className={styles.banner}>
      <span>{appMessages.sample.notice}</span>
      <a href={window.location.pathname} className={styles.leave}>
        {appMessages.sample.leave}
      </a>
    </div>
  );
}
