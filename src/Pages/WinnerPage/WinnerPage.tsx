import { useLocation, useParams } from "react-router-dom";
import { useEffect, useState } from "react";
import WinnerScreen from "./WinnerScreen";
import { http } from "../../lib/http";

type GameResultsDTO = {
  data: {
    winner: string | null;
    answers: Array<{
      round: number;
      text: string;
      correct_index: number;
    }>;
  };
};

export type WinnerLocationState = {
  winner?: string | null;
};

export default function WinnerPage() {
  const { code } = useParams<{ code: string }>();
  const gameCode = code ?? "";
  const location = useLocation();
  const initialWinner =
    (location.state as WinnerLocationState | null)?.winner ?? null;
  const [winner, setWinner] = useState<string | null>(initialWinner);

  useEffect(() => {
    if (!gameCode) return;

    let isActive = true;

    const fetchResults = async () => {
      const path = `/api/v1/games/${encodeURIComponent(gameCode)}/results`;
      const maxAttempts = 8;
      let attempt = 0;
      let delayMs = 250;

      while (isActive && attempt < maxAttempts) {
        attempt += 1;
        try {
          const response = await http<GameResultsDTO>(path, {
            method: "GET",
            cache: "no-store",
          });
          if (!isActive) return;
          setWinner(response.data.winner);
          return;
        } catch (err: unknown) {
          const status =
            err && typeof err === "object" && "status" in err
              ? (err as { status?: unknown }).status
              : undefined;
          const msg = err instanceof Error ? err.message : String(err);
          console.warn(
            `Winner fetch failed (attempt ${attempt}/${maxAttempts}):`,
            msg,
            `(status: ${status})`
          );

          if (
            status === 422 ||
            status === 404 ||
            (typeof msg === "string" &&
              msg.toLowerCase().includes("not between rounds"))
          ) {
            if (attempt < maxAttempts) {
              const jitter = Math.floor(Math.random() * 150);
              await new Promise((res) => setTimeout(res, delayMs + jitter));
              delayMs = Math.min(1500, Math.round(delayMs * 1.4));
              continue;
            }
          }

          return;
        }
      }
    };

    void fetchResults();

    return () => {
      isActive = false;
    };
  }, [gameCode]);

  return (
    <WinnerScreen
      title="FIFA QUIZ CHAMPION"
      message={winner ? "Congratulations on your victory!" : "Game completed"}
      name={winner ?? "Champion"}
      primaryColor="#007A33"
      secondaryColor="#F4C300"
      overlayOpacity={0.4}
      confettiPieces={300}
    />
  );
}
