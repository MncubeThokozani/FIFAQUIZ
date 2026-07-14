import { useCallback } from "react";
import { useParams } from "react-router-dom";
import { useGameState } from "../AdminLobbyPage/hooks/useGameState";
import { useGameScreenSync } from "../../hooks/useGameScreenSync";
import { ROUND_COUNTDOWN_SECONDS } from "../../constants/game";
import CountDown from "./CountDown";

type Props = {
  role: "host" | "player";
};

export default function GameCountDownPage({ role }: Props) {
  const { code } = useParams<{ code: string }>();
  const gameCode = code ?? "";
  const { state } = useGameState(gameCode, { pollIntervalMs: 500 });
  const { syncScreens } = useGameScreenSync(gameCode);

  const finish = useCallback(() => {
    void syncScreens();
  }, [syncScreens]);

  const isSuddenDeath = !!state?.countdownIsSuddenDeath;
  const label = isSuddenDeath
    ? "SUDDEN DEATH"
    : `ROUND ${state?.roundNumber ?? 1}`;

  return (
    <CountDown
      key={role}
      seconds={ROUND_COUNTDOWN_SECONDS}
      endsAt={state?.countdownEndsAt}
      label={label}
      onComplete={finish}
    />
  );
}
