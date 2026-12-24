import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { axeViolations } from "../../test/axe";
import type { LoggedEvent } from "../crawl-session";
import EventList, { type EventListProps } from "./EventList";

afterEach(cleanup);

// Only the fields the list reads.
const event = (fields: object) => ({ _receivedAt: 1_790_000_000_000, ...fields }) as LoggedEvent;
const added = (id: number) =>
  event({
    type: "NODE_ADDED",
    node: { node_id: String(id), url: `https://x.org/page-${String(id)}` },
  });
const tick = event({ type: "PIPELINE_EVENT", stage: "request", phase: "started" });

function show(props: Partial<EventListProps> = {}) {
  const onSeek = vi.fn();
  const eventLog = Array.from({ length: 5_000 }, (_, i) => (i % 2 === 0 ? added(i) : tick));
  const all: EventListProps = {
    eventLog,
    replayIndex: null,
    hidden: new Set(["PIPELINE_EVENT"]),
    onToggleType: vi.fn(),
    onSeek,
    ...props,
  };
  return { ...render(<EventList {...all} />), onSeek };
}

const events = () => within(screen.getByRole("list", { name: "Events" }));

describe("EventList", () => {
  it("draws a few of thousands of events and starts at the newest", async () => {
    const { container, onSeek } = show();
    expect(events().getAllByRole("button").length).toBeLessThan(60);
    fireEvent.click(events().getByRole("button", { name: /page-4998/ }));
    expect(onSeek).toHaveBeenCalledWith(4998);
    expect(await axeViolations(container)).toEqual([]);
  });

  it("follows the replay, also to an event that is filtered out", () => {
    show({ replayIndex: 1000 });
    expect(
      events()
        .getByRole("button", { name: /page-1000/ })
        .getAttribute("aria-current"),
    ).toBe("step");
    cleanup();
    show({ replayIndex: 2001 });
    expect(events().getByRole("button", { name: /page-2000/ })).toBeTruthy();
  });

  it("says so when every event is filtered out", () => {
    show({ hidden: new Set(["PIPELINE_EVENT", "NODE_ADDED"]) });
    expect(screen.getByText(/No events match/)).toBeTruthy();
  });
});
