import { useEffect, useState } from "react";
import styles from "./PlayerLobbyPage.module.css";
import { useNavigate, useParams } from "react-router-dom";
import { useGameState } from "../AdminLobbyPage/hooks/useGameState";
import { useGameChannel } from "../../hooks/useGameChannel";
import {
  getEliminatedPath,
  getQuizPath,
  getStoredPlayerName,
  isCountdownPayload,
  isPlayerEliminatedInState,
} from "../../lib/gameFlow";
import { useGameScreenSync } from "../../hooks/useGameScreenSync";
import Lottie from "lottie-react";
type LottieData = object;

export interface PlayerLobbyPageProps {
  message?: string;
  backgroundColor?: string;
  lottieUrl?: string;
}

function PlayerLobbyPage({
  message = "Waiting for game to start...",
  backgroundColor = "linear-gradient(to top, #007A33, #F4C300)",
  lottieUrl,
}: PlayerLobbyPageProps) {
  const [lottieData, setLottieData] = useState<LottieData | null>(null);

  const { code } = useParams<{ code: string }>();
  const gameCode = code ?? "";
  const navigate = useNavigate();
  const { state, reload } = useGameState(gameCode, { pollIntervalMs: 3000 });
  useGameScreenSync(gameCode);
  const gameStatus = state?.status;

  useGameChannel(gameCode, {
    onConnected: () => {
      reload();
    },
    onMessage: (msg) => {
      if (!msg?.type) return;

      if (msg.type === "countdown_started" && isCountdownPayload(msg.payload)) {
        navigate(getQuizPath(gameCode), {
          state: { countdown: msg.payload },
        });
        return;
      }

      if (
        msg.type === "player_joined" ||
        msg.type === "player_ready" ||
        msg.type === "player_renamed"
      ) {
        reload();
      }
    },
  });

  useEffect(() => {
    if (!state) return;

    const me = getStoredPlayerName();
    if (isPlayerEliminatedInState(me, state.players)) {
      navigate(getEliminatedPath(gameCode), { replace: true });
      return;
    }

    if (gameStatus === "countdown") {
      navigate(getQuizPath(gameCode), {
        state: {
          countdown: {
            round_number: state.roundNumber,
            ends_at: state.countdownEndsAt ?? undefined,
          },
        },
      });
    }
  }, [gameCode, gameStatus, navigate, state]);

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

        const localAnimation = await import("./Soccer.json");
        if (isActive) setLottieData(localAnimation.default as LottieData);
      } catch (error) {
        console.warn(error);
      }
    })();

    return () => {
      isActive = false;
    };
  }, [lottieUrl]);

  return (
    <div
      className={styles["player-lobby"]}
      style={{ background: backgroundColor }}
    >
      <p className={styles["lobby-message"]}>{message}</p>
      <div className={styles["lottie-container"]}>
        {lottieData ? (
          <Lottie animationData={lottieData} loop />
        ) : (
          <div className={styles["lottie-fallback"]} />
        )}
      </div>
    </div>
  );
}

export default PlayerLobbyPage;
