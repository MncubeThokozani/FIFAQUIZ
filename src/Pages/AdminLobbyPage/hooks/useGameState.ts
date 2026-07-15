import { useCallback, useEffect, useRef, useState } from "react";
import { useGameChannel } from "../../../hooks/useGameChannel";
import type { GameState } from "../types/games";

// Import the service - adjust path if needed
import * as gamesService from "../services/games.service";

type UseGameStateOptions = {
  /** Canonical state reconciliation interval (ms) */
  pollIntervalMs?: number | null;
  /** Enable real-time updates via ActionCable */
  enableRealtime?: boolean;
  /** Manual mode: don't auto-fetch, only update via channel or manual reload */
  manualMode?: boolean;
};

export function useGameState(
  gameCode?: string,
  options: UseGameStateOptions = {}
) {
  const {
    pollIntervalMs = 3000,
    enableRealtime = true,
    manualMode = false,
  } = options;

  const [state, setState] = useState<GameState | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [isConnected, setIsConnected] = useState<boolean>(false);

  const abortRef = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const pollIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const latestRequestRef = useRef(0);

  // Fetch game state from API
  const load = useCallback(
    async (signal?: AbortSignal) => {
      if (!gameCode) return;
      const requestId = ++latestRequestRef.current;

      setIsLoading(true);
      setError(null);

      try {
        const newState = await gamesService.fetchGameState(gameCode);
        if (
          !mounted.current ||
          signal?.aborted ||
          requestId !== latestRequestRef.current
        ) return;
        setState(newState);
      } catch (err: unknown) {
        if (err instanceof Error && err.name === "AbortError") return;
        if (!mounted.current || requestId !== latestRequestRef.current) return;
        setError(
          err instanceof Error ? err.message : "Failed to fetch game state"
        );
      } finally {
        if (mounted.current && requestId === latestRequestRef.current) {
          setIsLoading(false);
        }
      }
    },
    [gameCode]
  );

  // Start/stop polling based on connection state
  const startPolling = useCallback(() => {
    if (!pollIntervalMs) return; // disabled
    if (pollIntervalRef.current) return;
    pollIntervalRef.current = setInterval(() => {
      load();
    }, pollIntervalMs);
  }, [load, pollIntervalMs]);

  const stopPolling = useCallback(() => {
    if (pollIntervalRef.current) {
      clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = null;
    }
  }, []);

  /** Realtime events trigger immediate canonical state refreshes. */
  useGameChannel(
    enableRealtime ? gameCode : undefined,
    {
      onConnected: () => {
        setIsConnected(true);
        // Reconcile immediately and keep a lightweight poll running. A live
        // socket can remain connected while an individual event is missed.
        load();
        if (!manualMode) startPolling();
      },
      onDisconnected: () => {
        setIsConnected(false);

        // Start polling as fallback when WebSocket disconnects
        if (!manualMode) {
          startPolling();
        }
      },
      onMessage: (msg) => {
        // Handle different message types from the server
        switch (msg.type) {
          case "game_state_update":
            if (msg.payload) {
              const transformed = gamesService.transformChannelState(msg.payload);
              if (transformed) {
                setState(transformed);
              } else {
                load();
              }
            } else {
              load();
            }
            break;

          case "countdown_started":
          case "game_state_changed":
          case "player_joined":
          case "player_ready":
          case "player_eliminated":
          case "round_started":
          case "question_started":
          case "round_ended":
          case "sudden_death_eliminated":
          case "sudden_death_complete":
          case "game_finished":
            load();
            break;

          case "round_result":
            // Fetch canonical state immediately; periodic reconciliation stays
            // active in case a later transition event is missed.
            load();
            break;

          default:
            // Unknown message type, optionally log or ignore
            console.debug("Unknown message type in useGameState:", msg.type);
        }
      },
      onError: (err) => {
        console.error("GameChannel error:", err);
        setError(err.message);

        // Start polling on error
        if (!manualMode) {
          startPolling();
        }
      },
    }
  );

  // Initial load and fallback polling setup
  useEffect(() => {
    mounted.current = true;
    abortRef.current = new AbortController();

    // Initial load (unless in manual mode)
    if (!manualMode) {
      load(abortRef.current.signal);
    }

    // Keep canonical state refreshed even while realtime is connected.
    if (!manualMode) {
      startPolling();
    }

    return () => {
      mounted.current = false;
      stopPolling();
      abortRef.current?.abort();
    };
  }, [gameCode, load, enableRealtime, manualMode, startPolling, stopPolling]);

  return {
    state,
    isLoading,
    error,
    isConnected,
    reload: load,
  };
}
