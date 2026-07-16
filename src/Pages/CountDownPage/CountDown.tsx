import "./CountDown.css";
import { useEffect, useRef, useState } from "react";
import { ROUND_START_ANNOUNCEMENT_MS } from "../../constants/game";

type Props = {
  seconds?: number;
  endsAt?: string | null;
  onComplete?: () => void;
  label?: string;
  startMessage?: string;
};

function remainingSeconds(seconds: number, endsAt?: string | null): number {
  if (!endsAt) return seconds;
  const end = new Date(endsAt).getTime();
  if (!Number.isFinite(end)) return seconds;
  return Math.max(0, Math.ceil((end - Date.now()) / 1000));
}

function isActiveCountdownEndsAt(endsAt?: string | null): boolean {
  if (!endsAt) return false;
  const end = new Date(endsAt).getTime();
  return Number.isFinite(end) && end > Date.now();
}

export default function CountDown({ seconds = 3, endsAt, onComplete, label = "NEXT ROUND", startMessage }: Props) {
  const [secondsRemaining, setSecondsRemaining] = useState<number>(() =>
    remainingSeconds(seconds, endsAt)
  );
  const hasCompletedRef = useRef(false);
  const lockedAtZeroRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    if (isActiveCountdownEndsAt(endsAt)) {
      lockedAtZeroRef.current = false;
      hasCompletedRef.current = false;
    }

    if (lockedAtZeroRef.current) return;

    if (endsAt) {
      if (!isActiveCountdownEndsAt(endsAt)) {
        const next = remainingSeconds(seconds, endsAt);
        setSecondsRemaining(next);
        if (next === 0) {
          lockedAtZeroRef.current = true;
        }
        return;
      }

      setSecondsRemaining(remainingSeconds(seconds, endsAt));

      const intervalId = window.setInterval(() => {
        if (lockedAtZeroRef.current) return;

        const next = remainingSeconds(seconds, endsAt);
        setSecondsRemaining(next);
        if (next === 0) {
          lockedAtZeroRef.current = true;
          window.clearInterval(intervalId);
        }
      }, 100);

      return () => window.clearInterval(intervalId);
    }

    const fallbackEndsAt = Date.now() + seconds * 1000;
    setSecondsRemaining(Math.max(0, Math.ceil((fallbackEndsAt - Date.now()) / 1000)));

    const intervalId = window.setInterval(() => {
      if (lockedAtZeroRef.current) return;

      const next = Math.max(0, Math.ceil((fallbackEndsAt - Date.now()) / 1000));
      setSecondsRemaining(next);
      if (next === 0) {
        lockedAtZeroRef.current = true;
        window.clearInterval(intervalId);
      }
    }, 100);

    return () => window.clearInterval(intervalId);
  }, [endsAt, seconds]);

  useEffect(() => {
    if (secondsRemaining !== 0 || hasCompletedRef.current) return;

    hasCompletedRef.current = true;
    const completionTimer = window.setTimeout(() => {
      onCompleteRef.current?.();
    }, ROUND_START_ANNOUNCEMENT_MS);

    return () => window.clearTimeout(completionTimer);
  }, [secondsRemaining]);

  const resolvedStartMessage = startMessage ?? `${label} STARTS!`;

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
          {secondsRemaining > 0 ? secondsRemaining : resolvedStartMessage}
        </div>
        {secondsRemaining > 0 ? (
          <div className="begins-in">Begins In</div>
        ) : null}
      </div>
    </div>
  );
}
