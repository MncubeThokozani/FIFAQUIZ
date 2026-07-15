export type Player = {
  name: string;
  eliminated: boolean;
  isHost: boolean;
  ready: boolean;
};

export type GameState = {
  status: string;
  roundNumber: number;
  currentQuestionIndex: number;
  timeRemainingMs: number;
  countdownEndsAt?: string | null;
  countdownIsSuddenDeath: boolean;
  roundResultRevealed: boolean;
  winnerRevealed: boolean;
  suddenDeathActive: boolean;
  players: Player[];
  suddenDeathParticipants: unknown[];
  reviewRoundNumber: number;
};
