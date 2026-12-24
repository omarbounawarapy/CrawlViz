import { Button } from "../../shared/ui";
import { Page } from "../common";
import styles from "./ErrorBoundary.module.css";
import { errorMessages } from "./messages";

const PAGE_WIDTH_PX = 560;

export interface NotFoundPageProps {
  route: string;
  onNavigate: (section: "graph" | "run") => void;
}

/** An address that matches no section. Shown inside the shell so the nav stays usable. */
export default function NotFoundPage({ route, onNavigate }: NotFoundPageProps) {
  const copy = errorMessages.notFound;
  return (
    <Page title={copy.title} width={PAGE_WIDTH_PX} lead={copy.lead(route)}>
      <div className={styles.actions}>
        <Button
          variant="primary"
          onClick={() => {
            onNavigate("graph");
          }}
        >
          {copy.toGraph}
        </Button>
        <Button
          onClick={() => {
            onNavigate("run");
          }}
        >
          {copy.toRun}
        </Button>
      </div>
    </Page>
  );
}
