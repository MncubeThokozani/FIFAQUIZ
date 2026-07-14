import { Suspense, lazy, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import styles from "./EliminatedPage.module.css";

const Lottie = lazy(() => import("lottie-react"));
type LottieData = object;

export interface EliminatedPageProps {
  lottieUrl?: string;
}

export default function EliminatedPage({ lottieUrl }: EliminatedPageProps) {
  const { code } = useParams<{ code: string }>();
  const navigate = useNavigate();
  const playerName =
    sessionStorage.getItem("playerName") ?? localStorage.getItem("playerName");
  const [lottieData, setLottieData] = useState<LottieData | null>(null);

  useEffect(() => {
    let isActive = true;

    (async () => {
      try {
        if (lottieUrl) {
          const response = await fetch(lottieUrl, {
            headers: { Accept: "application/json" },
          });
          if (!response.ok) {
            throw new Error(`Failed to load Lottie: ${response.status}`);
          }
          const json = (await response.json()) as LottieData;
          if (isActive) setLottieData(json);
          return;
        }

        const localAnimation = await import("./EliminatedPageLottie.json");
        if (isActive) setLottieData(localAnimation.default as LottieData);
      } catch (error) {
        console.warn(error);
      }
    })();

    return () => {
      isActive = false;
    };
  }, [lottieUrl]);

  useEffect(() => {
    if (!playerName) {
      navigate("/", { replace: true });
    }

    window.history.replaceState({}, document.title, window.location.href);
  }, [playerName, navigate]);

  return (
    <div className={styles.wrapper}>
      <div className={styles.card}>
        <div className={styles.lottieContainer}>
          {lottieData ? (
            <Suspense fallback={<div className={styles.lottieFallback} />}>
              <Lottie animationData={lottieData} loop />
            </Suspense>
          ) : (
            <div className={styles.lottieFallback} />
          )}
        </div>

        <h1 className={styles.title}>You were eliminated</h1>
        <p className={styles.message}>
          Sorry <strong>{playerName ?? "player"}</strong> — you've been
          eliminated from the competition. Thank you for playing!
        </p>

        <p className={styles.submessage}>
          You can watch the rest of the game from the spectator screen or return
          to the lobby.
        </p>

        <div className={styles.actions}>
          <button
            className={styles.primaryButton}
            onClick={() =>
              navigate(`/game/${encodeURIComponent(code ?? "")}/winner`)
            }
          >
            View Final Winner
          </button>

          <button
            className={styles.secondaryButton}
            onClick={() => {
              navigate("/");
            }}
          >
            Back to Home
          </button>
        </div>
      </div>
    </div>
  );
}
