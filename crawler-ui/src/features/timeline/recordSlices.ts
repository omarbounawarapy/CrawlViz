/** One bar of the scrubber: a run of consecutive events of the record. */
export interface RecordSlice {
  /** The first and the last event in it, by index. */
  from: number;
  to: number;
  error: boolean;
  stop: boolean;
  /** 0 to 1: its activity against the busiest slice; an error or a stop stands at full height. */
  height: number;
}

const STOP_TYPES = new Set(["CRAWL_STOPPED", "__CRAWL_ENDED"]);
const ERROR_TYPE = "NODE_ERROR";
// A page passes many of these ticks, which would drown what the crawl found.
const UNCOUNTED_TYPE = "PIPELINE_EVENT";
const QUIET_HEIGHT = 0.22;

/** The record cut into at most `room` slices of equal length. */
export function recordSlices(types: readonly string[], total: number, room: number): RecordSlice[] {
  const slices = Math.max(1, Math.min(total || 1, room));
  const counts = new Array<number>(slices).fill(0);
  const errors = new Set<number>();
  const stops = new Set<number>();
  types.forEach((type, index) => {
    const slice = Math.min(slices - 1, Math.floor((index * slices) / Math.max(total, 1)));
    if (type === ERROR_TYPE) errors.add(slice);
    else if (STOP_TYPES.has(type)) stops.add(slice);
    if (type !== UNCOUNTED_TYPE) counts[slice] = (counts[slice] ?? 0) + 1;
  });
  const busiest = counts.reduce((most, count) => Math.max(most, count), 1);
  return counts.map((count, slice) => {
    const error = errors.has(slice);
    const stop = stops.has(slice);
    return {
      from: Math.floor((slice * total) / slices),
      to: Math.floor(((slice + 1) * total) / slices) - 1,
      error,
      stop,
      height: error || stop ? 1 : QUIET_HEIGHT + (1 - QUIET_HEIGHT) * (count / busiest),
    };
  });
}
