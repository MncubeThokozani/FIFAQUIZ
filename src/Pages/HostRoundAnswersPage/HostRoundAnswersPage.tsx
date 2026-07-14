import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  fetchRoundAnswers,
  fetchRoundResult,
  type RoundAnswersDTO,
} from "../AdminLobbyPage/services/games.service";
import { ApiError } from "../../lib/errors";
import { useGameScreenSync } from "../../hooks/useGameScreenSync";
import { getRoundAnswersTitle } from "../../lib/gameFlow";
import styles from "./HostRoundAnswersPage.module.css";

function getAnswerLabel(index: number): string {
  return String.fromCharCode(65 + index);
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return typeof error === "string" ? error : "Unable to load round answers";
}

function isRoundAnswersUnavailable(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;

  const message = error.message.toLowerCase();
  return (
    error.status === 422 ||
    message.includes("not between rounds") ||
    message.includes("completed rounds")
  );
}

function getRequestedRound(searchParams: URLSearchParams): number | undefined {
  const rawRound =
    searchParams.get("round_number") ?? searchParams.get("round");
  if (!rawRound) return undefined;

  const roundNumber = Number(rawRound);
  return Number.isInteger(roundNumber) && roundNumber > 0
    ? roundNumber
    : undefined;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

async function loadRoundAnswersWithRetry(
  gameCode: string,
  hostToken: string | undefined,
  requestedRound: number | undefined
): Promise<RoundAnswersDTO> {
  const maxAttempts = 6;
  let delayMs = 300;
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const answers = await fetchRoundAnswers(
        gameCode,
        hostToken,
        requestedRound
      );

      if (answers.questions.length > 0 || attempt === maxAttempts) {
        return answers;
      }

      lastError = new Error("Round answers are not ready yet");
    } catch (error) {
      lastError = error;

      if (!isRoundAnswersUnavailable(error) || attempt === maxAttempts) {
        throw error;
      }
    }

    await sleep(delayMs);
    delayMs = Math.min(2000, Math.round(delayMs * 1.6));
  }

  throw lastError ?? new Error("Unable to load round answers");
}

export default function HostRoundAnswersPage() {
  const { code } = useParams<{ code: string }>();
  const gameCode = code ?? "";
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const requestedRound = getRequestedRound(searchParams);
  const [data, setData] = useState<RoundAnswersDTO | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRevealing, setIsRevealing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { syncScreens } = useGameScreenSync(gameCode);

  useEffect(() => {
    let cancelled = false;

    const loadAnswers = async () => {
      const hostToken = localStorage.getItem("hostToken") ?? undefined;

      try {
        setIsLoading(true);
        setError(null);
        const answers = await loadRoundAnswersWithRetry(
          gameCode,
          hostToken,
          requestedRound
        );
        if (cancelled) return;
        setData(answers);
        setError(null);
      } catch (err) {
        if (cancelled) return;
        setError(getErrorMessage(err));
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    if (gameCode) {
      loadAnswers();
    }

    return () => {
      cancelled = true;
    };
  }, [gameCode, requestedRound]);

  const goToLeaderboard = async () => {
    const hostToken = localStorage.getItem("hostToken");
    if (!hostToken) {
      setError("Host token missing. Please rejoin as host.");
      return;
    }

    try {
      setIsRevealing(true);
      setError(null);
      await fetchRoundResult(gameCode, hostToken);
      navigate(`/game/${encodeURIComponent(gameCode)}/leaderboard`);
      void syncScreens();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setIsRevealing(false);
    }
  };

  const sortedQuestions = useMemo(
    () => [...(data?.questions ?? [])].sort((a, b) => a.index - b.index),
    [data?.questions]
  );

  return (
    <div className={styles.container}>
      <header className={styles.header}>
        <div>
          <span className={styles.eyebrow}>Game Code: {gameCode}</span>
          <h1 className={styles.title}>
            {getRoundAnswersTitle(data?.round_number)}
          </h1>
        </div>
        <button
          className={styles.primaryButton}
          onClick={() => {
            void goToLeaderboard();
          }}
          disabled={isRevealing}
        >
          {isRevealing ? "Revealing..." : "Show Leaderboard"}
        </button>
      </header>

      {isLoading ? (
        <div className={styles.statusPanel}>Loading round answers...</div>
      ) : null}

      {!isLoading && error ? (
        <div className={styles.statusPanel}>
          <p className={styles.errorText}>{error}</p>
        </div>
      ) : null}

      {!isLoading && !error && sortedQuestions.length === 0 ? (
        <div className={styles.statusPanel}>
          No answers were returned for this round yet.
        </div>
      ) : null}

      {!isLoading && sortedQuestions.length > 0 ? (
        <main className={styles.questionGrid}>
          {sortedQuestions.map((question) => {
            const correctIndex = question.correct_index;
            const correctAnswer =
              question.correct_answer || question.options[correctIndex] || "";

            return (
              <article
                key={`${question.round}-${question.index}`}
                className={styles.questionCard}
              >
                <div className={styles.questionMeta}>
                  Question {question.index + 1}
                </div>
                <h2 className={styles.questionText}>{question.text}</h2>

                <div className={styles.answerBanner}>
                  <span className={styles.answerLabel}>
                    {getAnswerLabel(correctIndex)}
                  </span>
                  <span>{correctAnswer}</span>
                </div>

                <div className={styles.optionsList}>
                  {question.options.map((option, index) => (
                    <div
                      key={`${question.index}-${index}`}
                      className={`${styles.optionRow} ${
                        index === correctIndex ? styles.correctOption : ""
                      }`}
                    >
                      <span className={styles.optionLetter}>
                        {getAnswerLabel(index)}
                      </span>
                      <span className={styles.optionText}>{option}</span>
                    </div>
                  ))}
                </div>
              </article>
            );
          })}
        </main>
      ) : null}
    </div>
  );
}
