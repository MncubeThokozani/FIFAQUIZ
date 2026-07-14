import { useCallback, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useGameChannel } from "./useGameChannel";
import { fetchGameState } from "../Pages/AdminLobbyPage/services/games.service";
import type { GameState } from "../Pages/AdminLobbyPage/types/games";
import {
  getEliminatedPath,
  getHostQuizPath,
  getQuizPath,
  getStoredPlayerName,
  isPlayerEliminatedInState,
  isPlayerInSuddenDeath,
  type CountdownStartedPayload,
} from "../lib/gameFlow";

type ScreenTarget = {
  path: string;
  state?: {
    countdown?: CountdownStartedPayload;
  };
};

function isHostSession(): boolean {
  return localStorage.getItem("amHost") === "true";
}

function encodeGamePath(gameCode: string, suffix: string): string {
  return `/game/${encodeURIComponent(gameCode)}${suffix}`;
}

export function resolveScreenForState(
  gameCode: string,
  state: GameState,
  currentPath: string,
  isHost: boolean
): ScreenTarget | null {
  if (isHost) {
    return resolveHostScreen(gameCode, state, currentPath);
  }

  return resolvePlayerScreen(gameCode, state, currentPath);
}

function resolveHostScreen(
  gameCode: string,
  state: GameState,
  currentPath: string
): ScreenTarget | null {
  if (state.status === "finished") {
    if (!currentPath.endsWith("/winner")) {
      return { path: encodeGamePath(gameCode, "/winner") };
    }
    return null;
  }

  if (state.status === "lobby") {
    const lobbyPath = `/lobby/${encodeURIComponent(gameCode)}`;
    return currentPath === lobbyPath ? null : { path: lobbyPath };
  }

  if (state.status === "countdown" || state.countdownEndsAt) {
    const hostPath = getHostQuizPath(gameCode);
    if (currentPath.endsWith("/host")) return null;

    return {
      path: hostPath,
      state: {
        countdown: {
          round_number: state.roundNumber,
          ends_at: state.countdownEndsAt ?? undefined,
          is_sudden_death: false,
        },
      },
    };
  }

  if (state.status === "in_round" || state.status === "sudden_death") {
    const hostPath = getHostQuizPath(gameCode);
    return currentPath.endsWith("/host") ? null : { path: hostPath };
  }

  if (state.status === "between_rounds") {
    if (currentPath.endsWith("/host")) {
      const roundQuery =
        state.roundNumber > 0 ? `?round_number=${state.roundNumber}` : "";
      return { path: encodeGamePath(gameCode, `/round-answers${roundQuery}`) };
    }
  }

  return null;
}

function resolvePlayerScreen(
  gameCode: string,
  state: GameState,
  currentPath: string
): ScreenTarget | null {
  const playerName = getStoredPlayerName();

  if (isPlayerEliminatedInState(playerName, state.players)) {
    const eliminatedPath = getEliminatedPath(gameCode);
    return currentPath.endsWith("/eliminated") ? null : { path: eliminatedPath };
  }

  if (state.status === "finished") {
    if (!currentPath.endsWith("/winner")) {
      return { path: encodeGamePath(gameCode, "/winner") };
    }
    return null;
  }

  if (state.status === "lobby") {
    const lobbyPath = `/player/lobby/${encodeURIComponent(gameCode)}`;
    return currentPath === lobbyPath ? null : { path: lobbyPath };
  }

  if (state.status === "countdown" || state.countdownEndsAt) {
    const quizPath = getQuizPath(gameCode);
    if (currentPath.endsWith("/question")) return null;

    return {
      path: quizPath,
      state: {
        countdown: {
          round_number: state.roundNumber,
          ends_at: state.countdownEndsAt ?? undefined,
          is_sudden_death: false,
        },
      },
    };
  }

  if (state.status === "in_round") {
    const quizPath = getQuizPath(gameCode);
    return currentPath.endsWith("/question") ? null : { path: quizPath };
  }

  if (state.status === "sudden_death") {
    if (!isPlayerInSuddenDeath(playerName, state.suddenDeathParticipants)) {
      const waitPath = encodeGamePath(gameCode, "/sudden-death-wait");
      return currentPath.endsWith("/sudden-death-wait") ? null : { path: waitPath };
    }

    const quizPath = getQuizPath(gameCode);
    return currentPath.endsWith("/question") ? null : { path: quizPath };
  }

  if (state.status === "between_rounds") {
    if (currentPath.endsWith("/question") || currentPath.endsWith("/host")) {
      const roundQuery =
        state.roundNumber > 0 ? `?round_number=${state.roundNumber}` : "";
      return {
        path: encodeGamePath(gameCode, `/player-round-answers${roundQuery}`),
      };
    }
  }

  return null;
}

export function useGameScreenSync(gameCode: string) {
  const navigate = useNavigate();
  const location = useLocation();
  const syncingRef = useRef(false);

  const syncScreens = useCallback(async () => {
    if (!gameCode || syncingRef.current) return;

    syncingRef.current = true;
    try {
      const state = await fetchGameState(gameCode);
      const target = resolveScreenForState(
        gameCode,
        state,
        location.pathname,
        isHostSession()
      );

      if (target && target.path !== location.pathname) {
        navigate(target.path, { replace: true, state: target.state });
      }

      window.dispatchEvent(
        new CustomEvent("fifa-game-refresh", {
          detail: { gameCode, state },
        })
      );
    } catch {
      // Keep the current screen during transient sync failures.
    } finally {
      syncingRef.current = false;
    }
  }, [gameCode, location.pathname, navigate]);

  useGameChannel(gameCode, {
    onMessage: (msg) => {
      if (msg.type === "game_state_changed") {
        void syncScreens();
      }
    },
  });

  return { syncScreens };
}
