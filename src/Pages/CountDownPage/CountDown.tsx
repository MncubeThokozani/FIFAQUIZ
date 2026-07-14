import "./CountDown.css";
import { useEffect, useState } from "react";

type Props = {
  seconds?: number;
  onComplete?: () => void;
  label?: string;
};

export default function CountDown({ seconds = 3, onComplete, label = "NEXT ROUND" }: Props) {
  const [secondsRemaining, setSecondsRemaining] = useState<number>(seconds);

  useEffect(() => {
    setSecondsRemaining(seconds);
    const intervalId = setInterval(() => {
      setSecondsRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(intervalId);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(intervalId);
  }, [seconds]);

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
