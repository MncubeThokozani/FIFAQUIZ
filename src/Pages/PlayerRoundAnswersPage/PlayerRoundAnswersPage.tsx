import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  fetchGameState,
  fetchRoundAnswers,
  fetchRoundResult,
  type RoundAnswersDTO,
} from "../AdminLobbyPage/services/games.service";
import { ApiError } from "../../lib/errors";
import { useGameChannel } from "../../hooks/useGameChannel";
import { useGameScreenSync } from "../../hooks/useGameScreenSync";
import { getEliminatedPath, getRoundAnswersTitle, getStoredPlayerName, isPlayerEliminatedInState } from "../../lib/gameFlow";
import styles from "../HostRoundAnswersPage/HostRoundAnswersPage.module.css";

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
  requestedRound: number | undefined
): Promise<RoundAnswersDTO> {
  const maxAttempts = 6;
  let delayMs = 300;
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const answers = await fetchRoundAnswers(
        gameCode,
        undefined,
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

export default function PlayerRoundAnswersPage() {
  const { code } = useParams<{ code: string }>();
  const gameCode = code ?? "";
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const requestedRound = getRequestedRound(searchParams);
  const [data, setData] = useState<RoundAnswersDTO | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [waitingForWinner, setWaitingForWinner] = useState(false);
  useGameScreenSync(gameCode);

  useEffect(() => {
    let cancelled = false;

    const loadAnswers = async () => {
      try {
        setIsLoading(true);
        setError(null);
        const answers = await loadRoundAnswersWithRetry(
          gameCode,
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

  useGameChannel(gameCode, {
    onMessage: (msg) => {
      if (msg.type === "game_finished") {
        const playerName = getStoredPlayerName();
        void fetchGameState(gameCode).then((state) => {
          if (isPlayerEliminatedInState(playerName, state.players)) {
            navigate(getEliminatedPath(gameCode), { replace: true });
            return;
          }
          navigate(`/game/${encodeURIComponent(gameCode)}/winner`, {
            replace: true,
          });
        });
        return;
      }

      if (msg.type === "round_result") {
        void (async () => {
          try {
            const state = await fetchGameState(gameCode);
            if (state.status === "finished") {
              setWaitingForWinner(true);
              return;
            }
            navigate(`/game/${encodeURIComponent(gameCode)}/round-result`);
          } catch {
            navigate(`/game/${encodeURIComponent(gameCode)}/round-result`);
          }
        })();
      }
    },
  });

  useEffect(() => {
    let cancelled = false;

    const pollForLeaderboard = async () => {
      try {
        const state = await fetchGameState(gameCode);
        if (cancelled) return;

        if (state.status === "finished") {
          setWaitingForWinner(true);
          if (state.winnerRevealed) {
            const playerName = getStoredPlayerName();
            if (isPlayerEliminatedInState(playerName, state.players)) {
              navigate(getEliminatedPath(gameCode), { replace: true });
              return;
            }
            navigate(`/game/${encodeURIComponent(gameCode)}/winner`, {
              replace: true,
            });
          }
          return;
        }

        await fetchRoundResult(gameCode);
        if (!cancelled) {
          navigate(`/game/${encodeURIComponent(gameCode)}/round-result`);
        }
      } catch {
        // Leaderboard is not revealed until the host continues.
      }
    };

    void pollForLeaderboard();
    const intervalId = window.setInterval(pollForLeaderboard, 2000);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [gameCode, navigate]);

  const sortedQuestions = useMemo(
    () => [...(data?.questions ?? [])].sort((a, b) => a.index - b.index),
    [data?.questions]
  );

  if (isLoading) {
    return (
      <div className={styles.container}>
        <div className={styles.statusPanel}>Loading round answers...</div>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <header className={styles.header}>
        <div>
          <span className={styles.eyebrow}>Game Code: {gameCode}</span>
          <h1 className={styles.title}>
            {getRoundAnswersTitle(data?.round_number)}
          </h1>
        </div>
      </header>

      <div className={styles.waitingBanner}>
        {waitingForWinner
          ? "Review the answers below. The host will reveal the winner shortly."
          : "Review the answers below. The host will reveal the leaderboard shortly."}
      </div>

      {error ? (
        <div className={styles.waitingBanner}>
          Some answers could not be loaded, but results will appear once the host
          continues.
        </div>
      ) : null}

      {sortedQuestions.length === 0 ? (
        <div className={styles.statusPanel}>
          No answers were returned for this round yet.
        </div>
      ) : (
        <main className={styles.questionGrid}>
          {sortedQuestions.map((question) => {
            const correctIndex = question.correct_index;

            return (
              <article
                key={`${question.round}-${question.index}`}
                className={styles.questionCard}
              >
                <div className={styles.questionMeta}>
                  Question {question.index + 1}
                </div>
                <h2 className={styles.questionText}>{question.text}</h2>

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
      )}
    </div>
  );
}
