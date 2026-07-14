import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useParams, useNavigate } from "react-router-dom";
import CountDown from "../CountDownPage/CountDown";
import QuizScreen from "../PlayerQuestionLobby/QuizScreen";
import { useGameChannel } from "../../hooks/useGameChannel";
import { useRoundCountdown } from "../../hooks/useRoundCountdown";
import { useGameScreenSync } from "../../hooks/useGameScreenSync";
import {
  fetchQuestion,
  submitAnswer,
  fetchGameState,
  type QuestionResponseDTO,
} from "../AdminLobbyPage/services/games.service";
import {
  getEliminatedPath,
  getStoredPlayerName,
  getSuddenDeathEliminatedNames,
  getPlayerRoundAnswersPath,
  isCountdownPayload,
  isPlayerEliminated,
  isPlayerEliminatedInState,
  isPlayerInSuddenDeath,
  isSuddenDeathQuestionRound,
  isCountdownExpired,
  type CountdownStartedPayload,
} from "../../lib/gameFlow";
import {
  ROUND_END_NAVIGATION_DELAY_MS,
  SUDDEN_DEATH_QUESTION_ROUND_NUMBER,
} from "../../constants/game";

type LocationState = {
  question?: QuestionResponseDTO;
  countdown?: CountdownStartedPayload;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object");
}

function isQuestionPayload(value: unknown): value is QuestionResponseDTO {
  return (
    isRecord(value) &&
    typeof value.round_number === "number" &&
    typeof value.index === "number" &&
    typeof value.text === "string" &&
    Array.isArray(value.options) &&
    typeof value.ends_at === "string"
  );
}

function getErrorMessage(value: unknown, fallback: string): string {
  if (value instanceof Error && value.message) return value.message;
  if (typeof value === "string" && value.trim()) return value;

  if (isRecord(value)) {
    const nested =
      isRecord(value.data) && isRecord(value.data.error)
        ? value.data.error.message
        : undefined;
    const message = value.message ?? nested;
    if (typeof message === "string" && message.trim()) return message;
  }

  return fallback;
}

function getQuestionKey(question: QuestionResponseDTO | null): string {
  if (!question) return "";
  return `${question.round_number}:${question.index}:${question.ends_at}`;
}

export default function QuizPage() {
  const { code } = useParams<{ code: string }>();
  const gameCode = code ?? "";
  const location = useLocation();
  const navigate = useNavigate();
  const locState = (location.state || {}) as LocationState;
  const initialQuestion = isQuestionPayload(locState.question)
    ? locState.question
    : null;
  const initialCountdown = isCountdownPayload(locState.countdown)
    ? locState.countdown
    : null;

  const [question, setQuestion] = useState<QuestionResponseDTO | null>(
    initialQuestion
  );
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const [playerName, setPlayerName] = useState<string>("");
  const questionRef = useRef<QuestionResponseDTO | null>(initialQuestion);
  const currentRoundRef = useRef(initialQuestion?.round_number ?? 0);
  const syncInFlightRef = useRef(false);

  const revealQuestion = useCallback((newQuestion: QuestionResponseDTO) => {
    if (getQuestionKey(questionRef.current) === getQuestionKey(newQuestion)) {
      return;
    }

    questionRef.current = newQuestion;
    setQuestion(newQuestion);
    setHasSubmitted(false);
    currentRoundRef.current = newQuestion.round_number;
  }, []);

  const {
    countdown,
    showQuiz,
    beginCountdown,
    completeCountdown,
    handleCountdownMessage,
    handleQuestionMessage,
    countdownLabel,
    countdownSeconds,
  } = useRoundCountdown<QuestionResponseDTO>({
    initialCountdown,
    onRevealQuestion: revealQuestion,
  });

  useGameScreenSync(gameCode);

  const ensureSuddenDeathAccess = useCallback(
    async (newQuestion: QuestionResponseDTO): Promise<boolean> => {
      try {
        const state = await fetchGameState(gameCode);
        const me = getStoredPlayerName();

        if (isPlayerEliminatedInState(me, state.players)) {
          sessionStorage.setItem("inSuddenDeath", "false");
          navigate(getEliminatedPath(gameCode), { replace: true });
          return false;
        }

        if (!isSuddenDeathQuestionRound(newQuestion.round_number)) return true;
        if (sessionStorage.getItem("inSuddenDeath") === "true") return true;

        if (isPlayerInSuddenDeath(me, state?.suddenDeathParticipants)) {
          sessionStorage.setItem("inSuddenDeath", "true");
          return true;
        }
      } catch {
        if (!isSuddenDeathQuestionRound(newQuestion.round_number)) return true;
      }

      sessionStorage.setItem("inSuddenDeath", "false");
      navigate(`/game/${encodeURIComponent(gameCode)}/sudden-death-wait`);
      return false;
    },
    [gameCode, navigate]
  );

  const syncQuestion = useCallback(
    async (newQuestion: QuestionResponseDTO) => {
      if (!(await ensureSuddenDeathAccess(newQuestion))) return;
      handleQuestionMessage(newQuestion);
    },
    [ensureSuddenDeathAccess, handleQuestionMessage]
  );

  const syncGameProgress = useCallback(async () => {
    if (!gameCode) return;

    try {
      const state = await fetchGameState(gameCode);
      const me = getStoredPlayerName();

      if (isPlayerEliminatedInState(me, state.players)) {
        sessionStorage.setItem("inSuddenDeath", "false");
        navigate(getEliminatedPath(gameCode), { replace: true });
        return;
      }

      if (state.status === "countdown" || state.countdownEndsAt) {
        if (isCountdownExpired(state.countdownEndsAt)) {
          completeCountdown();
          try {
            const data = await fetchQuestion(gameCode);
            await syncQuestion(data);
          } catch {
            // Server may still be opening the question; polling will retry.
          }
          return;
        }

        beginCountdown({
          round_number: state.roundNumber,
          ends_at: state.countdownEndsAt ?? undefined,
          is_sudden_death: false,
        });
        return;
      }

      if (state.status === "in_round" || state.status === "sudden_death") {
        completeCountdown();
        if (!questionRef.current) {
          try {
            const data = await fetchQuestion(gameCode);
            await syncQuestion(data);
          } catch {
            // Polling will retry.
          }
        }
      }

      if (state.status === "between_rounds") {
        const roundNumber = state.roundNumber;
        const query =
          typeof roundNumber === "number" && roundNumber > 0
            ? `?round_number=${roundNumber}`
            : "";
        navigate(`/game/${encodeURIComponent(gameCode)}/player-round-answers${query}`);
        return;
      }

      if (state.status === "finished") {
        navigate(`/game/${encodeURIComponent(gameCode)}/winner`);
        return;
      }

      if (state.status === "sudden_death") {
        if (!isPlayerInSuddenDeath(me, state.suddenDeathParticipants)) {
          sessionStorage.setItem("inSuddenDeath", "false");
          navigate(`/game/${encodeURIComponent(gameCode)}/sudden-death-wait`);
        }
      }
    } catch {
      // Keep the current screen during transient sync failures.
    }
  }, [beginCountdown, completeCountdown, gameCode, navigate, syncQuestion]);

  useGameChannel(gameCode, {
    onMessage: (msg) => {
      if (msg.type === "countdown_started") {
        handleCountdownMessage(msg.payload);
        return;
      }

      if (msg.type === "question_started") {
        if (!isQuestionPayload(msg.payload)) return;
        void syncQuestion(msg.payload);
      }

      if (msg.type === "round_ended") {
        const roundNumber = isRecord(msg.payload)
          ? (typeof msg.payload.round_number === "number"
              ? msg.payload.round_number
              : typeof msg.payload.round === "number"
                ? msg.payload.round
                : undefined)
          : undefined;
        const query = roundNumber ? `?round_number=${roundNumber}` : "";
        setTimeout(() => {
          navigate(`/game/${encodeURIComponent(gameCode)}/player-round-answers${query}`);
        }, ROUND_END_NAVIGATION_DELAY_MS);
      }

      if (msg.type === "sudden_death_eliminated" || msg.type === "sudden_death_complete") {
        sessionStorage.setItem("inSuddenDeath", "false");
        const eliminatedNames = getSuddenDeathEliminatedNames(msg.payload);
        if (isPlayerEliminated(getStoredPlayerName(), eliminatedNames)) {
          navigate(getEliminatedPath(gameCode), { replace: true });
          return;
        }

        window.setTimeout(() => {
          navigate(
            getPlayerRoundAnswersPath(gameCode, SUDDEN_DEATH_QUESTION_ROUND_NUMBER)
          );
        }, ROUND_END_NAVIGATION_DELAY_MS);
      }
    },
  });

  useEffect(() => {
    if (!gameCode || (!showQuiz && countdown)) return;

    let cancelled = false;

    const pollQuestion = async () => {
      if (syncInFlightRef.current || !showQuiz) return;
      syncInFlightRef.current = true;
      try {
        const data = await fetchQuestion(gameCode);
        if (!cancelled) {
          await syncQuestion(data);
        }
      } catch {
        if (!cancelled) {
          await syncGameProgress();
        }
      } finally {
        syncInFlightRef.current = false;
      }
    };

    void pollQuestion();
    const interval = window.setInterval(pollQuestion, 2000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [countdown, gameCode, showQuiz, syncGameProgress, syncQuestion]);

  useEffect(() => {
    const storedName =
      sessionStorage.getItem("playerName") ??
      localStorage.getItem("playerName") ??
      "";
    setPlayerName(storedName);
  }, []);

  const handleSubmitAnswer = async (selectedIndex: number | null) => {
    if (hasSubmitted || !question) return;
    if (selectedIndex === null) return;

    const playerId = sessionStorage.getItem("playerId");
    const reconnectToken = sessionStorage.getItem("reconnectToken");
    if (!playerId || !reconnectToken) return;

    setHasSubmitted(true);
    try {
      await submitAnswer(
        gameCode,
        parseInt(playerId),
        reconnectToken,
        selectedIndex
      );
    } catch (err: unknown) {
      setHasSubmitted(false);
      alert(`Failed to submit: ${getErrorMessage(err, "Failed to submit answer")}`);
    }
  };

  if (!showQuiz) {
    return (
      <CountDown
        seconds={countdownSeconds}
        label={countdownLabel}
        onComplete={completeCountdown}
      />
    );
  }

  if (!question) {
    return (
      <div className="p-4 text-muted">
        Waiting for the first question...
      </div>
    );
  }

  const questionIndex = typeof question.index === "number" ? question.index : 0;

  return (
    <div>
      {playerName && (
        <div
          style={{
            position: "fixed",
            top: 12,
            left: 16,
            color: "#FFFFFF",
            fontWeight: 900,
            zIndex: 1000,
          }}
        >
          {playerName}
        </div>
      )}
      <QuizScreen
        key={`q-${question.round_number}-${questionIndex}`}
        questionData={{
          question: question.text ?? "Question Text Missing",
          options: question.options ?? [],
          round_number: question.round_number ?? 1,
          ends_at: question.ends_at ?? null,
        }}
        questionNumber={questionIndex + 1}
        onNext={handleSubmitAnswer}
        hasSubmitted={hasSubmitted}
      />
    </div>
  );
}
