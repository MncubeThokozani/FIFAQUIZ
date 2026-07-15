import "./CountDown.css";
import { useEffect, useRef, useState } from "react";

type Props = {
  seconds?: number;
  endsAt?: string | null;
  onComplete?: () => void;
  label?: string;
};

const START_ANNOUNCEMENT_MS = 700;

function remainingSeconds(seconds: number, endsAt?: string | null): number {
  if (!endsAt) return seconds;
  const end = new Date(endsAt).getTime();
  if (!Number.isFinite(end)) return seconds;
  return Math.max(0, Math.ceil((end - Date.now()) / 1000));
}

export default function CountDown({ seconds = 3, endsAt, onComplete, label = "NEXT ROUND" }: Props) {
  const [secondsRemaining, setSecondsRemaining] = useState<number>(() =>
    remainingSeconds(seconds, endsAt)
  );
  const hasCompletedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    hasCompletedRef.current = false;
    const fallbackEndsAt = Date.now() + seconds * 1000;
    const tick = () => {
      const next = endsAt
        ? remainingSeconds(seconds, endsAt)
        : Math.max(0, Math.ceil((fallbackEndsAt - Date.now()) / 1000));
      setSecondsRemaining(next);
      if (next === 0) window.clearInterval(intervalId);
    };

    const intervalId = window.setInterval(tick, 100);
    tick();

    return () => window.clearInterval(intervalId);
  }, [endsAt, seconds]);

  useEffect(() => {
    if (secondsRemaining === 0 && !hasCompletedRef.current) {
      hasCompletedRef.current = true;
      const completionTimer = window.setTimeout(() => {
        onCompleteRef.current?.();
      }, START_ANNOUNCEMENT_MS);

      return () => window.clearTimeout(completionTimer);
    }
  }, [secondsRemaining]);

  const startMessage = `${label} STARTS!`;

  return (
    <div className="countdown-container">
      <div className="countdown-card">
        <div className="countdown-header">
          <h1 className="countdown-heading">FIFA Quiz</h1>
        </div>

        <p className="next-round">{label}</p>
        <hr className="countdown-divider" />

        <div
          className={`countdown ${
            secondsRemaining === 0 ? "countdown-start-message" : ""
          }`}
        >
          {secondsRemaining > 0 ? secondsRemaining : startMessage}
        </div>
        {secondsRemaining > 0 ? (
          <div className="begins-in">Begins In</div>
        ) : null}
      </div>
    </div>
  );
}
