import GameTimerPanel from "../../../components/GameTimerPanel/GameTimerPanel";

interface TimerProps {
  timeLeft: number;
  questionNumber: number;
  className?: string;
}

export default function Timer({ timeLeft, questionNumber, className = "" }: TimerProps) {
  return (
    <GameTimerPanel
      timeLeft={timeLeft}
      questionNumber={questionNumber}
      className={`player-game-timer ${className}`.trim()}
    />
  );
}
