import { describe, expect, it } from "vitest";
import { describeStageFailure } from "./stageErrors";

describe("describeStageFailure", () => {
  it("says a rate limit means slow down, without the exception name", () => {
    const text = describeStageFailure({
      stage: "fetch",
      error_type: "ClientResponseError",
      error_message: "429, message='Too Many Requests', url='https://example.org/a'",
    });
    expect(text.summary).toMatch(/slow down/);
    expect(text.advice).toMatch(/fetch workers/);
    expect(`${text.summary} ${text.advice}`).not.toMatch(/ClientResponseError/);
  });

  it("names a server error with its status", () => {
    const text = describeStageFailure({ stage: "fetch", error_type: "ClientResponseError", error_message: "503, x" });
    expect(text.summary).toBe("The server had an error (HTTP 503).");
  });

  it("tells the person where to add a missing key", () => {
    expect(describeStageFailure({ stage: "score", error_type: "LlmMissingKeyError" }).advice).toMatch(/config page/);
  });

  it("does not blame the site's rules when its robots.txt could not be read", () => {
    const text = describeStageFailure({ stage: "fetch", error_type: "RobotsUnreadable" });
    expect(text.summary).toMatch(/could not be read/);
    expect(text.summary).not.toMatch(/does not allow/);
  });

  it("falls back to the stage name for an error it does not know", () => {
    const text = describeStageFailure({ stage: "extract", error_type: "ValueError", error_message: "bad" });
    expect(text.summary).toBe("Something went wrong in the extract stage.");
    expect(text.summary).not.toMatch(/ValueError/);
  });
});
