import { SUDDEN_DEATH_QUESTION_ROUND_NUMBER, ROUND_COUNTDOWN_SECONDS } from "../constants/game";

export type SuddenDeathParticipant = string | { name?: unknown };

export type CountdownStartedPayload = {
  round_number: number;
  is_sudden_death?: boolean;
  ends_at?: string;
  seconds?: number;
};

export function isCountdownPayload(value: unknown): value is CountdownStartedPayload {
  return (
    Boolean(value) &&
    typeof value === "object" &&
    typeof (value as CountdownStartedPayload).round_number === "number"
  );
}

export function getCountdownSeconds(payload?: CountdownStartedPayload | null): number {
  if (payload?.seconds && payload.seconds > 0) return payload.seconds;
  return ROUND_COUNTDOWN_SECONDS;
}

export function isCountdownExpired(endsAt?: string | null): boolean {
  if (!endsAt) return false;
  const endsAtMs = new Date(endsAt).getTime();
  return Number.isFinite(endsAtMs) && endsAtMs <= Date.now();
}

export function isCountdownActive(
  endsAt?: string | null,
  status?: string
): boolean {
  if (endsAt) return !isCountdownExpired(endsAt);
  return status === "countdown";
}

export function getQuizPath(gameCode: string): string {
  return `/game/${encodeURIComponent(gameCode)}/question`;
}

export function getHostQuizPath(gameCode: string): string {
  return `/game/${encodeURIComponent(gameCode)}/host`;
}

export function getCountdownPath(gameCode: string, isHost: boolean): string {
  const role = isHost ? "host-countdown" : "countdown";
  return `/game/${encodeURIComponent(gameCode)}/${role}`;
}

export function isCountdownScreenPath(path: string): boolean {
  return path.endsWith("/countdown") || path.endsWith("/host-countdown");
}

export type QuestionStartedPayload = {
  round_number: number;
  index: number;
  text: string;
  options: string[];
  ends_at: string;
};

export function isQuestionStartedPayload(
  value: unknown
): value is QuestionStartedPayload {
  return (
    Boolean(value) &&
    typeof value === "object" &&
    typeof (value as QuestionStartedPayload).round_number === "number" &&
    typeof (value as QuestionStartedPayload).index === "number" &&
    typeof (value as QuestionStartedPayload).text === "string" &&
    Array.isArray((value as QuestionStartedPayload).options) &&
    typeof (value as QuestionStartedPayload).ends_at === "string"
  );
}

export function isSuddenDeathQuestionRound(roundNumber: unknown): boolean {
  return roundNumber === SUDDEN_DEATH_QUESTION_ROUND_NUMBER;
}

export function getRoundAnswersQuery(roundNumber: number): string {
  return roundNumber > 0 ? `?round_number=${roundNumber}` : "";
}

export function getHostRoundAnswersPath(gameCode: string, roundNumber: number): string {
  return encodeGamePath(gameCode, `/round-answers${getRoundAnswersQuery(roundNumber)}`);
}

export function getPlayerRoundAnswersPath(gameCode: string, roundNumber: number): string {
  return encodeGamePath(
    gameCode,
    `/player-round-answers${getRoundAnswersQuery(roundNumber)}`
  );
}

function encodeGamePath(gameCode: string, suffix: string): string {
  return `/game/${encodeURIComponent(gameCode)}${suffix}`;
}

export function getAnswersReviewRound(state: {
  status: string;
  roundNumber: number;
  roundResultRevealed: boolean;
  reviewRoundNumber: number;
}): number | null {
  if (state.roundResultRevealed) {
    return null;
  }

  if (state.reviewRoundNumber > 0) {
    return state.reviewRoundNumber;
  }

  if (state.status === "between_rounds" && state.roundNumber > 0) {
    return state.roundNumber;
  }

  return null;
}

export function getRoundAnswersTitle(roundNumber: unknown): string {
  return isSuddenDeathQuestionRound(roundNumber)
    ? "Sudden Death Answers"
    : `Round ${roundNumber ?? "-"} Answers`;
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
  suddenDeathPlayers?: unknown,
  nextState?: unknown
): boolean {
  // While sudden death is pending or in progress, keep showing the regular round leaderboard.
  if (nextState === "sudden_death") return false;
  if (Array.isArray(suddenDeathPlayers) && suddenDeathPlayers.length > 0) {
    return false;
  }

  return isSuddenDeathQuestionRound(roundNumber);
}

export function getSuddenDeathParticipants(
  suddenDeathParticipants?: unknown,
  suddenDeathPlayers?: unknown
): string[] {
  const participants = normalizeParticipantNames(suddenDeathParticipants);
  if (participants.length > 0) return participants;
  return normalizeParticipantNames(suddenDeathPlayers);
}

export function shouldShowSuddenDeathQualification(
  nextState: unknown,
  suddenDeathParticipants?: unknown,
  suddenDeathPlayers?: unknown
): boolean {
  if (nextState === "sudden_death") return false;
  return getSuddenDeathParticipants(suddenDeathParticipants, suddenDeathPlayers).length > 0;
}

export function isGoingToSuddenDeath(
  playerName: unknown,
  nextState: unknown,
  suddenDeathParticipants?: unknown,
  suddenDeathPlayers?: unknown
): boolean {
  return (
    nextState === "sudden_death" &&
    isPlayerInSuddenDeath(
      playerName,
      getSuddenDeathParticipants(suddenDeathParticipants, suddenDeathPlayers)
    )
  );
}

export function getSuddenDeathQualificationLabel(
  playerName: unknown,
  eliminatedNames: unknown,
  suddenDeathParticipants?: unknown,
  suddenDeathPlayers?: unknown,
  nextState?: unknown
): "QUALIFIED" | "ELIMINATED" | null {
  if (
    !shouldShowSuddenDeathQualification(
      nextState,
      suddenDeathParticipants,
      suddenDeathPlayers
    )
  ) {
    return null;
  }

  const participants = getSuddenDeathParticipants(
    suddenDeathParticipants,
    suddenDeathPlayers
  );
  const normalizedName = normalizeParticipantName(playerName);
  if (!normalizedName || !participants.includes(normalizedName)) {
    return null;
  }

  return isPlayerEliminated(playerName, eliminatedNames) ? "ELIMINATED" : "QUALIFIED";
}
