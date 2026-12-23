import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { API_STATUS_EVENT, UnreachableError } from "./http";
import { useApiMutation } from "./useApiMutation";
import { useApiResource } from "./useApiResource";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("useApiResource", () => {
  it("loads, then refetches with the same key", async () => {
    let calls = 0;
    const load = vi.fn(() => Promise.resolve(++calls));
    const { result } = renderHook(() => useApiResource("status", load));
    await waitFor(() => {
      expect(result.current.data).toBe(1);
    });
    expect(result.current.loading).toBe(false);

    act(() => {
      result.current.refetch();
    });
    await waitFor(() => {
      expect(result.current.data).toBe(2);
    });
  });

  it("loads nothing for a null key", () => {
    const load = vi.fn(() => Promise.resolve(1));
    const { result } = renderHook(() => useApiResource(null, load));
    expect(load).not.toHaveBeenCalled();
    expect(result.current.loading).toBe(false);
  });

  it("cancels the load a new key replaces and keeps only the new reply", async () => {
    const first = deferred<string>();
    const signals: AbortSignal[] = [];
    const replies: Record<string, Promise<string>> = { a: first.promise, b: Promise.resolve("b") };
    const { result, rerender } = renderHook(
      ({ key }) =>
        useApiResource(key, (signal) => {
          signals.push(signal);
          return replies[key] ?? Promise.reject(new Error("unknown"));
        }),
      { initialProps: { key: "a" } },
    );

    rerender({ key: "b" });
    await waitFor(() => {
      expect(result.current.data).toBe("b");
    });
    first.resolve("a");
    await Promise.resolve();
    expect(signals[0]?.aborted).toBe(true);
    expect(result.current.data).toBe("b");
  });

  it("keeps the error of a failed load", async () => {
    const { result } = renderHook(() => useApiResource("x", () => Promise.reject(new Error("down"))));
    await waitFor(() => {
      expect(result.current.error?.message).toBe("down");
    });
    expect(result.current.loading).toBe(false);
  });

  const announceReachable = (reachable: boolean) => {
    act(() => {
      window.dispatchEvent(new CustomEvent(API_STATUS_EVENT, { detail: { reachable } }));
    });
  };

  it("loads again by itself once an unreachable backend answers", async () => {
    const load = vi.fn<() => Promise<string>>().mockRejectedValueOnce(new UnreachableError()).mockResolvedValue("up");
    const { result } = renderHook(() => useApiResource("x", load));
    await waitFor(() => {
      expect(result.current.error).toBeInstanceOf(UnreachableError);
    });

    announceReachable(false);
    expect(load).toHaveBeenCalledTimes(1);
    announceReachable(true);
    await waitFor(() => {
      expect(result.current.data).toBe("up");
    });
    announceReachable(true);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("does not repeat a load the backend answered with an error", async () => {
    const load = vi.fn(() => Promise.reject(new Error("bad request")));
    const { result } = renderHook(() => useApiResource("x", load));
    await waitFor(() => {
      expect(result.current.error).not.toBeNull();
    });
    announceReachable(true);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("aborts on unmount and sets no state after it", async () => {
    const pending = deferred<number>();
    let seen: AbortSignal | undefined;
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { unmount } = renderHook(() =>
      useApiResource("x", (signal) => {
        seen = signal;
        return pending.promise;
      }),
    );
    unmount();
    pending.resolve(1);
    await Promise.resolve();
    expect(seen?.aborted).toBe(true);
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });
});

describe("useApiMutation", () => {
  it("tracks a run and returns its reply", async () => {
    const reply = deferred<string>();
    const { result } = renderHook(() => useApiMutation((name: string) => reply.promise.then((r) => `${r}:${name}`)));
    let done: Promise<string> | undefined;
    act(() => {
      done = result.current.mutate("wikiMD.json");
    });
    expect(result.current.pending).toBe(true);
    reply.resolve("started");
    await act(async () => {
      await expect(done).resolves.toBe("started:wikiMD.json");
    });
    expect(result.current.pending).toBe(false);
  });

  it("keeps the error of a failed run and can forget it", async () => {
    const { result } = renderHook(() => useApiMutation(() => Promise.reject(new Error("refused"))));
    await act(async () => {
      await expect(result.current.mutate()).rejects.toThrow("refused");
    });
    expect(result.current.error?.message).toBe("refused");
    act(() => {
      result.current.reset();
    });
    expect(result.current.error).toBeNull();
  });

  it("sets no state when the reply arrives after unmount", async () => {
    const reply = deferred<string>();
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { result, unmount } = renderHook(() => useApiMutation(() => reply.promise));
    let done: Promise<string> | undefined;
    act(() => {
      done = result.current.mutate();
    });
    unmount();
    reply.reject(new Error("late"));
    await expect(done).rejects.toThrow("late");
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });
});
