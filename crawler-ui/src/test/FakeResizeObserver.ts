/** jsdom has no ResizeObserver. Like the real one, this reports once when observation starts. */
export class FakeResizeObserver {
  static all: FakeResizeObserver[] = [];

  constructor(readonly report: () => void) {
    FakeResizeObserver.all.push(this);
  }

  observe() {
    this.report();
  }

  disconnect() {
    FakeResizeObserver.all = FakeResizeObserver.all.filter((observer) => observer !== this);
  }
}
