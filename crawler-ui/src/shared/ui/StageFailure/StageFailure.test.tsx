import { render, screen } from "@testing-library/react";
import { axeViolations } from "../../../test/axe";
import { describe, expect, it } from "vitest";
import { StageFailure } from "./StageFailure";

describe("StageFailure", () => {
  it("shows what happened and what to do instead of the exception name", () => {
    render(<StageFailure failure={{ stage: "fetch", error_type: "ClientResponseError", error_message: "429, x" }} />);
    expect(screen.getByText(/fetch: The server asked the crawler to slow down/)).toBeTruthy();
    expect(screen.getByText(/lower the fetch workers/)).toBeTruthy();
    expect(screen.getByText("Detail: 429, x")).toBeTruthy();
    expect(screen.queryByText(/^fetch: ClientResponseError/)).toBeNull();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<StageFailure failure={{ stage: "score", error_type: "ValueError" }} />);
    expect(await axeViolations(container)).toEqual([]);
  });
});
