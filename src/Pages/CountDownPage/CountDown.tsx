import "./CountDown.css";
import { useEffect, useState } from "react";

type Props = {
  seconds?: number;
  endsAt?: string | null;
  onComplete?: () => void;
  label?: string;
};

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

  useEffect(() => {
    setSecondsRemaining(remainingSeconds(seconds, endsAt));
    const intervalId = setInterval(() => {
      setSecondsRemaining((previous) => {
        const next = endsAt
          ? remainingSeconds(seconds, endsAt)
          : Math.max(0, previous - 1);
        if (next === 0) {
          clearInterval(intervalId);
        }
        return next;
      });
    }, 200);

    return () => clearInterval(intervalId);
  }, [endsAt, seconds]);

  useEffect(() => {
    if (secondsRemaining === 0) {
      onComplete?.();
    }
  }, [secondsRemaining, onComplete]);

  return (
    <div className="countdown-container">
      <div className="countdown-card">
        <div className="countdown-header">
          <h1 className="countdown-heading">FIFA Quiz</h1>
        </div>

        <p className="next-round">{label}</p>
        <hr className="countdown-divider" />

        <div className="countdown">{secondsRemaining}</div>
        <div className="begins-in">Begins In</div>
      </div>
    </div>
  );
}
