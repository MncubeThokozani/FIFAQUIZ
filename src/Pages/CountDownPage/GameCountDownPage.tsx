import { useCallback, useRef } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useGameState } from "../AdminLobbyPage/hooks/useGameState";
import { useGameScreenSync } from "../../hooks/useGameScreenSync";
import { useGameChannel } from "../../hooks/useGameChannel";
import { fetchQuestion } from "../AdminLobbyPage/services/games.service";
import {
  getHostQuizPath,
  getQuizPath,
  isQuestionStartedPayload,
  type QuestionStartedPayload,
} from "../../lib/gameFlow";
import { ROUND_COUNTDOWN_SECONDS } from "../../constants/game";
import CountDown from "./CountDown";

type Props = {
  role: "host" | "player";
};

export default function GameCountDownPage({ role }: Props) {
  const { code } = useParams<{ code: string }>();
  const gameCode = code ?? "";
  const navigate = useNavigate();
  const { state } = useGameState(gameCode, { pollIntervalMs: 500 });
  useGameScreenSync(gameCode);

  const pendingQuestionRef = useRef<QuestionStartedPayload | null>(null);
  const hasNavigatedRef = useRef(false);

  useGameChannel(gameCode, {
    onMessage: (msg) => {
      if (msg.type === "question_started" && isQuestionStartedPayload(msg.payload)) {
        pendingQuestionRef.current = msg.payload;
      }
    },
  });

  const navigateToQuiz = useCallback(async () => {
    if (hasNavigatedRef.current || !gameCode) return;
    hasNavigatedRef.current = true;

    let question = pendingQuestionRef.current;
    if (!question) {
      try {
        question = await fetchQuestion(gameCode);
      } catch {
        // Quiz screen polling will recover if the question isn't ready yet.
      }
    }

    const path = role === "host" ? getHostQuizPath(gameCode) : getQuizPath(gameCode);
    navigate(path, {
      replace: true,
      state: question ? { question } : undefined,
    });
  }, [gameCode, navigate, role]);

  const finish = useCallback(() => {
    void navigateToQuiz();
  }, [navigateToQuiz]);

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
