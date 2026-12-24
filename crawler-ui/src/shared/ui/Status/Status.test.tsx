import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { Status } from "./Status";

afterEach(cleanup);

describe("Status", () => {
  it("is announced, unless it sits in a table row", () => {
    const { rerender } = render(<Status ok>Saved</Status>);
    expect(screen.getByRole("status").textContent).toBe("Saved");
    rerender(
      <Status ok live={false}>
        Saved
      </Status>,
    );
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("differs by the shape of its mark, not by colour alone", () => {
    const { container, rerender } = render(<Status ok>Saved</Status>);
    expect(container.querySelector("rect")).not.toBeNull();
    rerender(<Status ok={false}>Not saved</Status>);
    expect(container.querySelector("rect")).toBeNull();
    expect(container.querySelector("path")).not.toBeNull();
  });
});
