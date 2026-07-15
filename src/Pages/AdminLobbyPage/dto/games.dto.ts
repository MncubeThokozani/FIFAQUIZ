export type ApiPlayerDTO = {
  name: string;
  eliminated: boolean;
  is_host: boolean;
  ready: boolean;
};

export type GameStateDTO = {
  status: string;
  round_number: number;
  current_question_index: number;
  time_remaining_ms: number;
  countdown_ends_at?: string | null;
  countdown_is_sudden_death?: boolean;
  round_result_revealed?: boolean;
  winner_revealed?: boolean;
  sudden_death_active?: boolean;
  players: ApiPlayerDTO[];
  sudden_death_participants: unknown[];
  review_round_number?: number | null;
};

export type GameStateResponseDTO = {
  data: GameStateDTO;
};
