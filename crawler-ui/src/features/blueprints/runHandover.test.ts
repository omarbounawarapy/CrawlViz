import { afterEach, expect, it, vi } from "vitest";
import { saveRunHandover, takeRunHandover } from "./runHandover";

afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

it("hands a blueprint over once", () => {
  saveRunHandover("wikiMD.json");
  expect(takeRunHandover()).toBe("wikiMD.json");
  expect(takeRunHandover()).toBeNull();
});

it("hands over nothing when storage is blocked", () => {
  const blocked = () => {
    throw new Error("blocked");
  };
  vi.stubGlobal("sessionStorage", { setItem: blocked, getItem: blocked, clear: vi.fn() });
  expect(() => {
    saveRunHandover("wikiMD.json");
  }).not.toThrow();
  expect(takeRunHandover()).toBeNull();
});
