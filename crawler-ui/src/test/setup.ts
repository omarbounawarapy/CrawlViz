/** What jsdom leaves out and the pages use. Runs before every test file. */
import { afterEach, vi } from "vitest";
import { dropKeptEdits } from "../shared/lib";

// Files that test without a page have no Element.
if (typeof Element !== "undefined") {
  Element.prototype.scrollIntoView = vi.fn();
  afterEach(dropKeptEdits);
}
