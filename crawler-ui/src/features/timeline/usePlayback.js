import { useRef, useEffect, useState } from "react";

const SPEEDS = [1, 4, 16];
const TICK_MS = 80;
const EVENTS_PER_SECOND = 12;

/**
 * Playback of the record: steps forward at a readable pace, then hands back to live. Any manual
 * move stops it.
 */
export default function usePlayback({ position, last, isReplaying, onSeek, onExitReplay }) {
  const [playing, setPlaying] = useState(false);
  const [speedIdx, setSpeedIdx] = useState(0);
  const posRef = useRef(position);
  const lastRef = useRef(last);
  useEffect(() => {
    posRef.current = position;
    lastRef.current = last;
  });
  useEffect(() => {
    if (!playing) return undefined;
    const step = Math.max(1, Math.round(SPEEDS[speedIdx] * EVENTS_PER_SECOND * (TICK_MS / 1000)));
    const id = setInterval(() => {
      const next = posRef.current + step;
      if (next >= lastRef.current) {
        setPlaying(false);
        onExitReplay();
      } else onSeek(next);
    }, TICK_MS);
    return () => clearInterval(id);
  }, [playing, speedIdx, onSeek, onExitReplay]);

  const togglePlay = () => {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (!isReplaying) onSeek(0);
    setPlaying(true);
  };
  const stepBy = (d) => {
    setPlaying(false);
    onSeek(Math.min(Math.max(position + d, 0), last));
  };
  const goLive = () => {
    setPlaying(false);
    onExitReplay();
  };
  const goToStart = () => {
    setPlaying(false);
    onSeek(0);
  };
  return {
    playing,
    speed: SPEEDS[speedIdx],
    nextSpeed: () => setSpeedIdx((speedIdx + 1) % SPEEDS.length),
    pause: () => setPlaying(false),
    togglePlay,
    stepBy,
    goLive,
    goToStart,
  };
}
