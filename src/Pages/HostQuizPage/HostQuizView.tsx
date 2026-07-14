import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useLocation, useNavigate } from "react-router-dom";
import { useGameChannel } from "../../hooks/useGameChannel";
import { useGameState } from "../AdminLobbyPage/hooks/useGameState";
import { useSyncedTimer } from "../../hooks/useSyncedTimer";
import { useRoundCountdown } from "../../hooks/useRoundCountdown";
import { useGameScreenSync } from "../../hooks/useGameScreenSync";
import GameTimerPanel from "../../components/GameTimerPanel/GameTimerPanel";
import { fetchQuestion, hostNext } from "../AdminLobbyPage/services/games.service";
import {
  isCountdownPayload,
  isCountdownExpired,
  isSuddenDeathQuestionRound,
  type CountdownStartedPayload,
} from "../../lib/gameFlow";
import { ROUND_END_NAVIGATION_DELAY_MS } from "../../constants/game";
import CountDown from "../CountDownPage/CountDown";
import "./HostQuizView.css";

interface QuestionData {
  text: string;
  options: string[];
  index: number;
  round_number: number;
  ends_at?: string;
  time_remaining_ms?: number;
  timeRemainingMs?: number;
  correct_index?: number;
  correctIndex?: number;
}

type HostQuizLocationState = {
  question?: QuestionData;
  countdown?: CountdownStartedPayload;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object");
}

function isQuestionData(value: unknown): value is QuestionData {
  return (
    isRecord(value) &&
    typeof value.text === "string" &&
    Array.isArray(value.options) &&
    typeof value.index === "number" &&
    typeof value.round_number === "number"
  );
}

function getCorrectIndex(question: QuestionData): number | null {
  if (typeof question.correct_index === "number") return question.correct_index;
  if (typeof question.correctIndex === "number") return question.correctIndex;
  return null;
}

function getRoundNumber(value: unknown): number | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const roundNumber = record.round_number ?? record.roundNumber ?? record.round;
  return typeof roundNumber === "number" && Number.isFinite(roundNumber)
    ? roundNumber
    : null;
}

function toPositiveRound(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return Math.trunc(value);
  }

  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    if (Number.isInteger(parsed) && parsed > 0) return parsed;
  }

  return undefined;
}

const LAST_QUESTION_AUTO_ADVANCE_MS = 1500;

export default function HostQuizView() {
  const { code } = useParams<{ code: string }>();
  const gameCode = code ?? "";
  const location = useLocation();
  const navigate = useNavigate();

  const locationState = (location.state || {}) as HostQuizLocationState;
  const initialQuestion = isQuestionData(locationState.question)
    ? locationState.question
    : null;
  const initialCountdown = isCountdownPayload(locationState.countdown)
    ? locationState.countdown
    : null;

  const [question, setQuestion] = useState<QuestionData | null>(initialQuestion);
  const [isAdvancing, setIsAdvancing] = useState(false);
  const isAdvancingRef = useRef(false);
  const questionRef = useRef<QuestionData | null>(initialQuestion);
  const syncInFlightRef = useRef(false);
  const currentRoundRef = useRef(initialQuestion?.round_number || 0);
  const lastQuestionIndexRef = useRef<number | null>(
    typeof initialQuestion?.index === "number" ? initialQuestion.index : null
  );

  const { state } = useGameState(gameCode, { pollIntervalMs: 2000 });
  const { syncScreens } = useGameScreenSync(gameCode);

  const revealQuestion = useCallback((newQuestion: QuestionData) => {
    questionRef.current = newQuestion;
    setQuestion(newQuestion);
    lastQuestionIndexRef.current =
      typeof newQuestion.index === "number" ? newQuestion.index : null;
    currentRoundRef.current = newQuestion.round_number;
  }, []);

  const {
    showQuiz,
    beginCountdown,
    completeCountdown,
    handleQuestionMessage,
    countdownLabel,
    countdownSeconds,
  } = useRoundCountdown<QuestionData>({
    initialCountdown,
    onRevealQuestion: revealQuestion,
  });

  const loadQuestionFromApi = useCallback(async () => {
    const currentQuestion = await fetchQuestion(gameCode);
    handleQuestionMessage({
      text: currentQuestion.text,
      options: currentQuestion.options || [],
      index: currentQuestion.index,
      round_number: currentQuestion.round_number,
      ends_at: currentQuestion.ends_at,
    });
  }, [gameCode, handleQuestionMessage]);

  const resetQuestion = useCallback(() => {
    questionRef.current = null;
    setQuestion(null);
  }, []);

  const startCountdown = useCallback(
    (payload: CountdownStartedPayload) => {
      resetQuestion();
      beginCountdown(payload);
    },
    [beginCountdown, resetQuestion]
  );

  const navigateToRoundAnswers = useCallback(
    (roundNumber?: unknown) => {
      const resolvedRound =
        toPositiveRound(roundNumber) ??
        toPositiveRound(question?.round_number) ??
        toPositiveRound(currentRoundRef.current);
      const params = new URLSearchParams();

      if (resolvedRound) {
        params.set("round_number", String(resolvedRound));
      }

      const query = params.toString();
      navigate(
        `/game/${encodeURIComponent(gameCode)}/round-answers${
          query ? `?${query}` : ""
        }`
      );
    },
    [gameCode, navigate, question?.round_number]
  );

  const scheduleRoundAnswersNavigation = useCallback(
    (roundNumber?: unknown) => {
      window.setTimeout(() => {
        navigateToRoundAnswers(roundNumber);
      }, ROUND_END_NAVIGATION_DELAY_MS);
    },
    [navigateToRoundAnswers]
  );

  useEffect(() => {
    if (!gameCode || questionRef.current || !showQuiz) return;

    let cancelled = false;

    const pollQuestion = async () => {
      if (syncInFlightRef.current || questionRef.current || !showQuiz) return;
      syncInFlightRef.current = true;
      try {
        await loadQuestionFromApi();
      } catch (err) {
        if (!cancelled) {
          console.warn("Unable to load current question for host view:", err);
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
  }, [gameCode, loadQuestionFromApi, showQuiz]);

  useEffect(() => {
    if (state?.status === "countdown" || state?.countdownEndsAt) {
      if (isCountdownExpired(state.countdownEndsAt)) {
        completeCountdown();
        if (!questionRef.current) {
          void loadQuestionFromApi().catch(() => {
            // Polling will retry.
          });
        }
        return;
      }

      startCountdown({
        round_number: state.roundNumber,
        ends_at: state.countdownEndsAt ?? undefined,
        is_sudden_death: false,
      });
      return;
    }

    if (state?.status === "in_round" || state?.status === "sudden_death") {
      completeCountdown();
      if (!questionRef.current) {
        void loadQuestionFromApi().catch(() => {
          // Polling will retry.
        });
      }
    }
  }, [
    startCountdown,
    completeCountdown,
    loadQuestionFromApi,
    state?.countdownEndsAt,
    state?.roundNumber,
    state?.status,
  ]);

  useGameChannel(gameCode, {
    onMessage: (msg) => {
      if (msg.type === "countdown_started") {
        if (isCountdownPayload(msg.payload)) {
          startCountdown(msg.payload);
        }
        return;
      }

      if (msg.type === "question_started") {
        if (!isQuestionData(msg.payload)) return;
        const newQuestion = msg.payload;
        handleQuestionMessage({
          text: newQuestion.text,
          options: newQuestion.options || [],
          index: newQuestion.index,
          round_number: newQuestion.round_number,
          ends_at: newQuestion.ends_at,
          time_remaining_ms: newQuestion.time_remaining_ms ?? newQuestion.timeRemainingMs,
          correct_index: newQuestion.correct_index ?? newQuestion.correctIndex,
        });
      }

      if (msg.type === "round_ended") {
        scheduleRoundAnswersNavigation(getRoundNumber(msg.payload));
      }

      if (msg.type === "sudden_death_eliminated") {
        navigate(`/game/${encodeURIComponent(gameCode)}/leaderboard`);
      }

      if (msg.type === "game_finished") {
        navigate(`/game/${encodeURIComponent(gameCode)}/winner`);
      }
    },
  });

  const handleNextQuestion = useCallback(async () => {
    if (isAdvancingRef.current) return;

    const hostToken = localStorage.getItem("hostToken");
    if (!hostToken) return;

    try {
      isAdvancingRef.current = true;
      setIsAdvancing(true);
      const result = await hostNext(gameCode, hostToken);

      if (result.round_ended) {
        scheduleRoundAnswersNavigation(result.round_number);
        return;
      }

      if (result.sudden_death_ended) {
        navigate(
          result.next_status === "finished"
            ? `/game/${encodeURIComponent(gameCode)}/winner`
            : `/game/${encodeURIComponent(gameCode)}/leaderboard`
        );
        return;
      }

      if (result.countdown_started) {
        startCountdown({
          round_number: result.round_number ?? 1,
          is_sudden_death: result.is_sudden_death,
          ends_at: result.ends_at,
          seconds: result.seconds,
        });
        return;
      }

      if (!result.sudden_death_in_progress && !result.countdown_in_progress) {
        const nextQuestion = await fetchQuestion(gameCode);
        handleQuestionMessage({
          text: nextQuestion.text,
          options: nextQuestion.options || [],
          index: nextQuestion.index,
          round_number: nextQuestion.round_number,
          ends_at: nextQuestion.ends_at,
        });
      }

      void syncScreens();
    } catch (err) {
      console.error("Error advancing question:", err);
      alert("Failed to advance to next question. Check console for details.");
    } finally {
      isAdvancingRef.current = false;
      setIsAdvancing(false);
    }
  }, [
    startCountdown,
    gameCode,
    handleQuestionMessage,
    navigate,
    scheduleRoundAnswersNavigation,
    syncScreens,
  ]);

  const handleNextQuestionRef = useRef(handleNextQuestion);
  handleNextQuestionRef.current = handleNextQuestion;

  const endsAt =
    question?.ends_at ||
    (question?.time_remaining_ms
      ? new Date(Date.now() + question.time_remaining_ms).toISOString()
      : null);
  const timeLeft = useSyncedTimer(endsAt, 20);
  const correctIndex = question ? getCorrectIndex(question) : null;
  const revealAnswer = timeLeft === 0 && correctIndex !== null;
  const isLastRegularQuestion =
    !!question &&
    !isSuddenDeathQuestionRound(question.round_number) &&
    question.index === 4;

  useEffect(() => {
    if (timeLeft !== 0 || !isLastRegularQuestion || isAdvancingRef.current) {
      return;
    }

    const timer = window.setTimeout(() => {
      if (!isAdvancingRef.current) {
        void handleNextQuestionRef.current();
      }
    }, LAST_QUESTION_AUTO_ADVANCE_MS);

    return () => window.clearTimeout(timer);
  }, [timeLeft, isLastRegularQuestion]);

  const players = state?.players ?? [];
  const activePlayers = players.filter((p) => !p.eliminated);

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
      <div className="host-quiz-loading">
        <p>Waiting for the first question...</p>
      </div>
    );
  }

  return (
    <div className="host-quiz-view">
      <div className="host-header">
        <div className="host-title">
          <h1>Host Control Panel</h1>
          <span className="game-code">Game Code: {gameCode}</span>
        </div>
        <GameTimerPanel timeLeft={timeLeft} className="host-game-timer" />
      </div>

      <div className="question-section">
        <div className="question-header">
          <span className="question-number">
            Question {(question.index ?? 0) + 1}
          </span>
          <span className="round-number">
            Round {question.round_number ?? 1}
          </span>
        </div>
        <div className="question-text">
          <h2>{question.text}</h2>
        </div>
      </div>

      <div className="options-grid">
        {(question.options || []).map((option, idx) => (
          <div
            key={idx}
            className={`option-card option-${idx} ${
              revealAnswer && idx === correctIndex ? "correct" : ""
            }`}
          >
            <div className="option-letter">{String.fromCharCode(65 + idx)}</div>
            <div className="option-text">{option}</div>
          </div>
        ))}
      </div>

      {revealAnswer && correctIndex !== null && (
        <div className="correct-answer-banner">
          Correct answer: {String.fromCharCode(65 + correctIndex)} —{" "}
          {question.options[correctIndex]}
        </div>
      )}

      <div className="players-section">
        <h3>Active Players ({activePlayers.length})</h3>
        <div className="players-grid">
          {activePlayers.map((player) => (
            <div key={player.name} className="player-card">
              <div className="player-name">{player.name}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="host-controls">
        <button
          className="btn-next"
          onClick={() => {
            void handleNextQuestion();
          }}
          disabled={isAdvancing}
        >
          {isAdvancing
            ? "Advancing..."
            : isLastRegularQuestion
              ? "End Round →"
              : "Next Question →"}
        </button>
      </div>
    </div>
  );
}
