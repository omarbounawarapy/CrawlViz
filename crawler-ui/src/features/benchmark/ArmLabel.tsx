import { armName } from "./arms";
import styles from "./ArmLabel.module.css";

/** An arm's plain name, then the id its result files and commands use. */
export default function ArmLabel({ id }: { id: string }) {
  const name = armName(id);
  return (
    <>
      {name}
      {name !== id && (
        <>
          {" "}
          <code className={styles.id}>{id}</code>
        </>
      )}
    </>
  );
}
