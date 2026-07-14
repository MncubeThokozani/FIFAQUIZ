import { Suspense, lazy, useEffect, useState } from "react";
import styles from "./PlayerLobbyPage.module.css";
import { useNavigate, useParams } from "react-router-dom";
import { useGameState } from "../AdminLobbyPage/hooks/useGameState";
import { useGameChannel } from "../../hooks/useGameChannel";

const Lottie = lazy(() => import("lottie-react"));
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
  const gameStatus = state?.status;
  const amHost = localStorage.getItem("amHost") === "true";

  useGameChannel(gameCode, {
    onConnected: () => {
      console.log("WS connected for game", gameCode);
      reload();
    },
    onMessage: (msg) => {
      console.log("GameChannel message:", msg);
      if (!msg?.type) return;
      
      if (msg.type === "question_started") {
        console.log("Received question_started broadcast. Navigating to quiz.");
        navigate(`/game/${encodeURIComponent(gameCode)}/question`, {
          state: { question: msg.payload },
        });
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
    if (!gameStatus) return;
    console.log(
      `Polling state update: status=${gameStatus}, amHost=${amHost}`
    );
    
    if (gameStatus !== "lobby") {
      console.log(
        `Game status changed to ${gameStatus}. Navigating to quiz.`
      );
      navigate(`/game/${encodeURIComponent(gameCode)}/question`);
    }
  }, [gameStatus, gameCode, navigate, amHost]);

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

        const localAnimation = await import("./PlayerLobbyPageLottie.json");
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
          <Suspense fallback={<div className={styles["lottie-fallback"]} />}>
            <Lottie animationData={lottieData} loop />
          </Suspense>
        ) : (
          <div className={styles["lottie-fallback"]} />
        )}
      </div>
    </div>
  );
}

export default PlayerLobbyPage;
