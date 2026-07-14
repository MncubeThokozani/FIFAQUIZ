import { useEffect, useState } from "react";
import styles from "./WaitingSuddenDeathPage.module.css";
import { useParams, useNavigate } from "react-router-dom";
import { useGameChannel } from "../../hooks/useGameChannel";
import Lottie from "lottie-react";
import { fetchGameState } from "../AdminLobbyPage/services/games.service";
import {
  getEliminatedPath,
  getCountdownPath,
  getStoredPlayerName,
  getSuddenDeathEliminatedNames,
  getPlayerRoundAnswersPath,
  isPlayerEliminated,
  isPlayerEliminatedInState,
  isPlayerInSuddenDeath,
  isSuddenDeathQuestionRound,
} from "../../lib/gameFlow";
import {
  ROUND_END_NAVIGATION_DELAY_MS,
  SUDDEN_DEATH_QUESTION_ROUND_NUMBER,
} from "../../constants/game";
import { useGameScreenSync } from "../../hooks/useGameScreenSync";

type LottieData = object;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object");
}

export interface WaitingSuddenDeathPageProps {
  message?: string;
  lottieUrl?: string;
}

function WaitingSuddenDeathPage({
  message = "Game is in Sudden Death",
  lottieUrl,
}: WaitingSuddenDeathPageProps) {
  const { code } = useParams<{ code: string }>();
  const gameCode = code ?? "";
  const navigate = useNavigate();
  useGameScreenSync(gameCode);
  const [lottieData, setLottieData] = useState<LottieData | null>(null);

  useEffect(() => {
    let isActive = true;
    (async () => {
      try {
        if (lottieUrl) {
          const response = await fetch(lottieUrl, {
            headers: { Accept: "application/json" },
          });
          if (!response.ok)
            throw new Error(`Failed to load Lottie: ${response.status}`);
          const json = (await response.json()) as LottieData;
          if (isActive) setLottieData(json);
          return;
        }

        const localAnimation = await import("./WaitingSuddenDeathPageLottie.json");
        if (isActive) setLottieData(localAnimation.default as LottieData);
      } catch (error) {
        console.warn(error);
      }
    })();
    return () => {
      isActive = false;
    };
  }, [lottieUrl]);

  useGameChannel(gameCode, {
    onMessage: (msg) => {
      if (msg.type === "round_ended" || msg.type === "sudden_death_complete") {
        window.setTimeout(() => {
          navigate(
            getPlayerRoundAnswersPath(gameCode, SUDDEN_DEATH_QUESTION_ROUND_NUMBER)
          );
        }, ROUND_END_NAVIGATION_DELAY_MS);
      }

      if (msg.type === "sudden_death_eliminated") {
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

      if (msg.type === "game_finished") {
        navigate(`/game/${encodeURIComponent(gameCode)}/winner`);
      }

      if (msg.type === "countdown_started" && isRecord(msg.payload)) {
        const nextRound = msg.payload.round_number;
        if (isSuddenDeathQuestionRound(nextRound)) {
          void (async () => {
            try {
              const state = await fetchGameState(gameCode);
              const me = getStoredPlayerName();

              if (isPlayerEliminatedInState(me, state.players)) {
                navigate(getEliminatedPath(gameCode), { replace: true });
                return;
              }

              if (isPlayerInSuddenDeath(me, state.suddenDeathParticipants)) {
                sessionStorage.setItem("inSuddenDeath", "true");
                navigate(getCountdownPath(gameCode, false));
              }
            } catch {
              // Stay on waiting page if participation cannot be confirmed.
            }
          })();
          return;
        }

        navigate(getCountdownPath(gameCode, false));
        return;
      }

      if (msg.type === "question_started" && isRecord(msg.payload)) {
        const nextRound = msg.payload.round_number;
        if (isSuddenDeathQuestionRound(nextRound)) {
          void (async () => {
            try {
              const state = await fetchGameState(gameCode);
              const me = getStoredPlayerName();

              if (isPlayerEliminatedInState(me, state.players)) {
                navigate(getEliminatedPath(gameCode), { replace: true });
                return;
              }

              if (isPlayerInSuddenDeath(me, state.suddenDeathParticipants)) {
                sessionStorage.setItem("inSuddenDeath", "true");
                navigate(`/game/${encodeURIComponent(gameCode)}/question`, {
                  state: { question: msg.payload },
                });
              }
            } catch {
              // Stay on the waiting page if participation cannot be confirmed.
            }
          })();
          return;
        }

        navigate(`/game/${encodeURIComponent(gameCode)}/question`, {
          state: { question: msg.payload },
        });
      }
    },
  });

  return (
    <div className={styles.wrapper}>
      <div className={styles.card}>
        <h1 className={styles.title}>{message}</h1>
        <p className={styles.subtitle}>
          Tie-breaker in progress. Hang tight while sudden death plays out.
        </p>
        <div className={styles.lottieContainer}>
          {lottieData ? (
            <Lottie animationData={lottieData} loop />
          ) : (
            <div className={styles.lottieFallback} />
          )}
        </div>
      </div>
    </div>
  );
}

export default WaitingSuddenDeathPage;
