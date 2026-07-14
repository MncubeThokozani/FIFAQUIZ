import { SUDDEN_DEATH_QUESTION_ROUND_NUMBER } from "../constants/game";

export type SuddenDeathParticipant = string | { name?: unknown };

export function isSuddenDeathQuestionRound(roundNumber: unknown): boolean {
  return roundNumber === SUDDEN_DEATH_QUESTION_ROUND_NUMBER;
}

export function normalizeParticipantName(value: unknown): string {
  if (typeof value === "string") return value.trim().toLowerCase();

  if (value && typeof value === "object" && "name" in value) {
    const name = (value as { name?: unknown }).name;
    return typeof name === "string" ? name.trim().toLowerCase() : "";
  }

  return "";
}

export function normalizeParticipantNames(
  participants: unknown
): string[] {
  if (!Array.isArray(participants)) return [];

  return participants
    .map(normalizeParticipantName)
    .filter((name) => name.length > 0);
}

export function isPlayerInSuddenDeath(
  playerName: unknown,
  participants: unknown
): boolean {
  const normalizedName = normalizeParticipantName(playerName);
  return (
    normalizedName.length > 0 &&
    normalizeParticipantNames(participants).includes(normalizedName)
  );
}

export function getStoredPlayerName(): string {
  return (
    sessionStorage.getItem("playerName") ??
    localStorage.getItem("playerName") ??
    ""
  ).trim();
}

export function isPlayerEliminated(
  playerName: unknown,
  eliminatedNames: unknown
): boolean {
  const normalizedName = normalizeParticipantName(playerName);
  if (!normalizedName) return false;

  return normalizeParticipantNames(
    Array.isArray(eliminatedNames) ? eliminatedNames : []
  ).includes(normalizedName);
}

export function getEliminatedPath(gameCode: string): string {
  return `/game/${encodeURIComponent(gameCode)}/eliminated`;
}

export function getSuddenDeathEliminatedNames(payload: unknown): string[] {
  if (!payload || typeof payload !== "object") return [];

  const record = payload as {
    names?: unknown;
    name?: unknown;
    eliminated?: unknown;
  };

  if (Array.isArray(record.names)) {
    return normalizeParticipantNames(record.names);
  }

  if (typeof record.name === "string" && record.name.trim()) {
    return [record.name.trim()];
  }

  if (typeof record.eliminated === "string" && record.eliminated.trim()) {
    return [record.eliminated.trim()];
  }

  if (Array.isArray(record.eliminated)) {
    return normalizeParticipantNames(record.eliminated);
  }

  return [];
}

export function isPlayerEliminatedInState(
  playerName: unknown,
  players: Array<{ name?: unknown; eliminated?: unknown }> | undefined
): boolean {
  if (!players) return false;

  const normalizedName = normalizeParticipantName(playerName);
  if (!normalizedName) return false;

  return players.some(
    (player) =>
      normalizeParticipantName(player.name) === normalizedName &&
      Boolean(player.eliminated)
  );
}

export function isSuddenDeathResult(
  roundNumber: unknown,
  suddenDeathPlayers: unknown
): boolean {
  return (
    isSuddenDeathQuestionRound(roundNumber) ||
    (Array.isArray(suddenDeathPlayers) && suddenDeathPlayers.length > 0)
  );
}
