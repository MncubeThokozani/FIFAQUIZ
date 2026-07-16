import { useCallback, useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useGameChannel } from "./useGameChannel";
import { fetchGameState } from "../Pages/AdminLobbyPage/services/games.service";
import type { GameState } from "../Pages/AdminLobbyPage/types/games";
import {
  getEliminatedPath,
  getCountdownPath,
  getHostQuizPath,
  getQuizPath,
  getStoredPlayerName,
  getAnswersReviewRound,
  getHostRoundAnswersPath,
  getPlayerRoundAnswersPath,
  isCountdownActive,
  isCountdownScreenPath,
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
  const sessionRole = sessionStorage.getItem("amHost");
  if (sessionRole !== null) return sessionRole === "true";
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
    const reviewRound = getAnswersReviewRound(state);
    if (reviewRound) {
      const answersPath = getHostRoundAnswersPath(gameCode, reviewRound);
      return currentPath.endsWith("/round-answers") ? null : { path: answersPath };
    }

    if (state.winnerRevealed) {
      return currentPath.endsWith("/winner")
        ? null
        : { path: encodeGamePath(gameCode, "/winner") };
    }

    // Stay on round answers until the host reveals the winner — skip the
    // post-final leaderboard when the game is already over.
    return null;
  }

  if (state.status === "lobby") {
    const lobbyPath = `/lobby/${encodeURIComponent(gameCode)}`;
    return currentPath === lobbyPath ? null : { path: lobbyPath };
  }

  // Answer review must win over countdown/quiz so rounds never skip straight
  // to the next question before players see the previous round's answers.
  const reviewRound = getAnswersReviewRound(state);
  if (reviewRound) {
    const answersPath = getHostRoundAnswersPath(gameCode, reviewRound);
    return currentPath.endsWith("/round-answers") ? null : { path: answersPath };
  }

  if (isCountdownActive(state.countdownEndsAt, state.status)) {
    const countdownPath = getCountdownPath(gameCode, true);
    return currentPath === countdownPath ? null : { path: countdownPath };
  }

  if (state.status === "in_round") {
    const hostPath = getHostQuizPath(gameCode);
    if (currentPath.endsWith("/host")) return null;
    if (isCountdownScreenPath(currentPath)) return null;
    return { path: hostPath };
  }

  if (state.status === "sudden_death") {
    if (state.suddenDeathActive) {
      const hostPath = getHostQuizPath(gameCode);
      if (currentPath.endsWith("/host")) return null;
      if (isCountdownScreenPath(currentPath)) return null;
      return { path: hostPath };
    }

    if (state.roundResultRevealed) {
      const leaderboardPath = encodeGamePath(gameCode, "/leaderboard");
      return currentPath === leaderboardPath ? null : { path: leaderboardPath };
    }
  }

  if (
    state.roundResultRevealed &&
    (state.status === "between_rounds" ||
      (state.status === "sudden_death" && !state.suddenDeathActive))
  ) {
    const leaderboardPath = encodeGamePath(gameCode, "/leaderboard");
    return currentPath === leaderboardPath ? null : { path: leaderboardPath };
  }

  if (state.status === "sudden_death" && !state.suddenDeathActive) {
    const leaderboardPath = encodeGamePath(gameCode, "/leaderboard");
    return currentPath === leaderboardPath ? null : { path: leaderboardPath };
  }

  return null;
}

function resolvePlayerScreen(
  gameCode: string,
  state: GameState,
  currentPath: string
): ScreenTarget | null {
  const playerName = getStoredPlayerName();
  const reviewRound = getAnswersReviewRound(state);

  // Everyone should see the answer review before moving to an eliminated or
  // winner screen. This is especially important after sudden death, because
  // the losing player is marked as eliminated before the review is revealed.
  if (reviewRound) {
    const answersPath = getPlayerRoundAnswersPath(gameCode, reviewRound);
    return currentPath.endsWith("/player-round-answers")
      ? null
      : { path: answersPath };
  }

  if (
    state.roundResultRevealed &&
    (state.status === "between_rounds" ||
      (state.status === "sudden_death" && !state.suddenDeathActive))
  ) {
    const resultPath = encodeGamePath(gameCode, "/round-result");
    return currentPath === resultPath ? null : { path: resultPath };
  }

  if (isPlayerEliminatedInState(playerName, state.players)) {
    const eliminatedPath = getEliminatedPath(gameCode);
    return currentPath.endsWith("/eliminated") ? null : { path: eliminatedPath };
  }

  if (state.status === "finished") {
    if (state.winnerRevealed) {
      return currentPath.endsWith("/winner")
        ? null
        : { path: encodeGamePath(gameCode, "/winner") };
    }

    // After the final round or sudden death, players stay on the answer
    // review screen until the host reveals the winner.
    if (reviewRound) {
      const answersPath = getPlayerRoundAnswersPath(gameCode, reviewRound);
      return currentPath.endsWith("/player-round-answers")
        ? null
        : { path: answersPath };
    }

    if (state.roundResultRevealed) {
      return null;
    }

    const resultPath = encodeGamePath(gameCode, "/round-result");
    return currentPath === resultPath ? null : { path: resultPath };
  }

  if (state.status === "lobby") {
    const lobbyPath = `/player/lobby/${encodeURIComponent(gameCode)}`;
    return currentPath === lobbyPath ? null : { path: lobbyPath };
  }

  if (isCountdownActive(state.countdownEndsAt, state.status)) {
    if (
      state.countdownIsSuddenDeath &&
      !isPlayerInSuddenDeath(playerName, state.suddenDeathParticipants)
    ) {
      const waitPath = encodeGamePath(gameCode, "/sudden-death-wait");
      return currentPath === waitPath ? null : { path: waitPath };
    }

    const countdownPath = getCountdownPath(gameCode, false);
    return currentPath === countdownPath ? null : { path: countdownPath };
  }

  if (state.status === "in_round") {
    const quizPath = getQuizPath(gameCode);
    if (currentPath.endsWith("/question")) return null;
    if (isCountdownScreenPath(currentPath)) return null;
    return { path: quizPath };
  }

  if (state.status === "sudden_death") {
    if (!state.suddenDeathActive) {
      if (state.roundResultRevealed) {
        const resultPath = encodeGamePath(gameCode, "/round-result");
        return currentPath === resultPath ? null : { path: resultPath };
      }

      const reviewRound = getAnswersReviewRound(state);
      if (reviewRound) {
        const answersPath = getPlayerRoundAnswersPath(gameCode, reviewRound);
        return currentPath.endsWith("/player-round-answers")
          ? null
          : { path: answersPath };
      }

      const resultPath = encodeGamePath(gameCode, "/round-result");
      return currentPath === resultPath ? null : { path: resultPath };
    }

    if (!isPlayerInSuddenDeath(playerName, state.suddenDeathParticipants)) {
      const waitPath = encodeGamePath(gameCode, "/sudden-death-wait");
      return currentPath.endsWith("/sudden-death-wait") ? null : { path: waitPath };
    }

    const quizPath = getQuizPath(gameCode);
    if (currentPath.endsWith("/question")) return null;
    if (isCountdownScreenPath(currentPath)) return null;
    return { path: quizPath };
  }

  if (state.status === "between_rounds" && state.roundResultRevealed) {
    const resultPath = encodeGamePath(gameCode, "/round-result");
    return currentPath === resultPath ? null : { path: resultPath };
  }

  return null;
}

export function useGameScreenSync(gameCode: string) {
  const navigate = useNavigate();
  const location = useLocation();
  const syncingRef = useRef(false);
  const pendingSyncRef = useRef(false);
  const pathRef = useRef(location.pathname);
  pathRef.current = location.pathname;

  const syncScreens = useCallback(async () => {
    if (!gameCode) return;

    if (syncingRef.current) {
      pendingSyncRef.current = true;
      return;
    }

    syncingRef.current = true;
    do {
      pendingSyncRef.current = false;
      try {
        const state = await fetchGameState(gameCode);
        const target = resolveScreenForState(
          gameCode,
          state,
          pathRef.current,
          isHostSession()
        );

        if (target && target.path !== pathRef.current) {
          pathRef.current = target.path;
          navigate(target.path, { replace: true, state: target.state });
        }

        window.dispatchEvent(
          new CustomEvent("fifa-game-refresh", {
            detail: { gameCode, state },
          })
        );
      } catch {
        // Keep the current screen during transient sync failures.
      }
    } while (pendingSyncRef.current);

    syncingRef.current = false;
  }, [gameCode, navigate]);

  useGameChannel(gameCode, {
    onConnected: () => {
      void syncScreens();
    },
    onMessage: (msg) => {
      if (
        msg.type === "game_state_changed" ||
        msg.type === "next_round_started" ||
        msg.type === "countdown_started" ||
        msg.type === "question_started" ||
        msg.type === "round_ended" ||
        msg.type === "round_result" ||
        msg.type === "sudden_death_complete" ||
        msg.type === "sudden_death_eliminated" ||
        msg.type === "game_finished"
      ) {
        void syncScreens();
      }
    },
  });

  useEffect(() => {
    void syncScreens();

    const pollId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void syncScreens();
      }
    }, 1000);

    const syncWhenActive = () => {
      if (document.visibilityState === "visible") {
        void syncScreens();
      }
    };

    window.addEventListener("focus", syncWhenActive);
    window.addEventListener("online", syncWhenActive);
    window.addEventListener("pageshow", syncWhenActive);
    document.addEventListener("visibilitychange", syncWhenActive);

    return () => {
      window.clearInterval(pollId);
      window.removeEventListener("focus", syncWhenActive);
      window.removeEventListener("online", syncWhenActive);
      window.removeEventListener("pageshow", syncWhenActive);
      document.removeEventListener("visibilitychange", syncWhenActive);
    };
  }, [syncScreens]);

  return { syncScreens };
}
