import { useCallback, useEffect, useRef } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useGameState } from "../AdminLobbyPage/hooks/useGameState";
import { useGameScreenSync } from "../../hooks/useGameScreenSync";
import { useGameChannel } from "../../hooks/useGameChannel";
import {
  fetchQuestion,
  waitForQuestion,
} from "../AdminLobbyPage/services/games.service";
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
  const prefetchInFlightRef = useRef(false);

  const storeQuestion = useCallback((question: QuestionStartedPayload) => {
    pendingQuestionRef.current = question;
  }, []);

  useGameChannel(gameCode, {
    onMessage: (msg) => {
      if (msg.type === "question_started" && isQuestionStartedPayload(msg.payload)) {
        storeQuestion(msg.payload);
      }
    },
  });

  useEffect(() => {
    if (!gameCode) return;

    let cancelled = false;

    const prefetchQuestion = async () => {
      if (cancelled || pendingQuestionRef.current || prefetchInFlightRef.current) {
        return;
      }

      prefetchInFlightRef.current = true;
      try {
        const question = await fetchQuestion(gameCode);
        if (!cancelled && isQuestionStartedPayload(question)) {
          storeQuestion(question);
        }
      } catch {
        // Keep polling until the question is published.
      } finally {
        prefetchInFlightRef.current = false;
      }
    };

    void prefetchQuestion();
    const intervalId = window.setInterval(prefetchQuestion, 400);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [gameCode, storeQuestion]);

  const navigateToQuiz = useCallback(async () => {
    if (hasNavigatedRef.current || !gameCode) return;

    let question = pendingQuestionRef.current;
    if (!question) {
      try {
        question = await waitForQuestion(gameCode);
        storeQuestion(question);
      } catch {
        // Quiz screen polling will recover if the question isn't ready yet.
      }
    }

    if (hasNavigatedRef.current) return;
    hasNavigatedRef.current = true;

    const path = role === "host" ? getHostQuizPath(gameCode) : getQuizPath(gameCode);
    navigate(path, {
      replace: true,
      state: question ? { question } : undefined,
    });
  }, [gameCode, navigate, role, storeQuestion]);

  const finish = useCallback(() => {
    void navigateToQuiz();
  }, [navigateToQuiz]);

  const isSuddenDeath = !!state?.countdownIsSuddenDeath;
  const label = isSuddenDeath ? "Sudden Death" : "ROUND";

  return (
    <CountDown
      key={role}
      seconds={ROUND_COUNTDOWN_SECONDS}
      endsAt={state?.countdownEndsAt}
      label={label}
      startMessage={isSuddenDeath ? "Sudden Death Starts" : undefined}
      onComplete={finish}
    />
  );
}
