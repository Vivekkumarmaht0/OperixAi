"use client";

import { useEffect, useRef, useState } from "react";

export function useSamplePlayback(messageCount: number) {
  const preview = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [step, setStep] = useState(-1);

  useEffect(() => {
    if (!preview.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => setVisible(entry.intersectionRatio >= 0.3),
      { threshold: 0.3 },
    );
    observer.observe(preview.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible || !playing) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const complete = step === messageCount;
    if (complete && reducedMotion.matches) return;
    let delay = step % 2 === 1 ? 1000 : 1400;
    if (step === -1 || step === 0) delay = 650;
    if (complete) delay = 4500;
    const timer = window.setTimeout(
      () => {
        if (reducedMotion.matches) setStep(messageCount);
        else setStep(complete ? 0 : step + 1);
      },
      reducedMotion.matches ? 0 : delay,
    );
    return () => window.clearTimeout(timer);
  }, [visible, playing, step, messageCount]);

  function stop() {
    setPlaying(false);
    setStep((current) => (current % 2 === 1 ? current + 1 : current));
  }

  return { preview, playing, step, stop };
}
