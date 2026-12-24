import { useEffect, useRef, useState } from "react";

const SPEEDS = [1, 4, 16] as const;
const TICK_MS = 80;
const EVENTS_PER_SECOND = 12;
const MS_PER_SECOND = 1000;

export interface PlaybackOptions {
  /** The event on screen, by index. */
  position: number;
  /** The newest event, by index. */
  last: number;
  isReplaying: boolean;
  onSeek: (index: number) => void;
  onExitReplay: () => void;
}

export interface Playback {
  playing: boolean;
  /** How many times faster than normal. */
  speed: number;
  nextSpeed: () => void;
  pause: () => void;
  togglePlay: () => void;
  stepBy: (events: number) => void;
  goLive: () => void;
  goToStart: () => void;
}

const nextOf = (speed: number) => SPEEDS.find((faster) => faster > speed) ?? SPEEDS[0];

/**
 * Playback of the record: steps forward at a readable pace, then hands back to live. Any manual
 * move stops it.
 */
export default function usePlayback(options: PlaybackOptions): Playback {
  const { position, last, isReplaying, onSeek, onExitReplay } = options;
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<number>(SPEEDS[0]);
  const range = useRef({ position, last });
  useEffect(() => {
    range.current = { position, last };
  });

  useEffect(() => {
    if (!playing) return undefined;
    const step = Math.max(1, Math.round((speed * EVENTS_PER_SECOND * TICK_MS) / MS_PER_SECOND));
    const id = setInterval(() => {
      const next = range.current.position + step;
      if (next < range.current.last) {
        onSeek(next);
        return;
      }
      setPlaying(false);
      onExitReplay();
    }, TICK_MS);
    return () => {
      clearInterval(id);
    };
  }, [playing, speed, onSeek, onExitReplay]);

  const seekByHand = (index: number) => {
    setPlaying(false);
    onSeek(index);
  };
  return {
    playing,
    speed,
    nextSpeed: () => {
      setSpeed(nextOf(speed));
    },
    pause: () => {
      setPlaying(false);
    },
    togglePlay: () => {
      if (!playing && !isReplaying) onSeek(0);
      setPlaying(!playing);
    },
    stepBy: (events) => {
      seekByHand(Math.min(Math.max(position + events, 0), last));
    },
    goLive: () => {
      setPlaying(false);
      onExitReplay();
    },
    goToStart: () => {
      seekByHand(0);
    },
  };
}
