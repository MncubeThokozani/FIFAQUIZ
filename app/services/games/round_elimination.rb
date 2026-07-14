# frozen_string_literal: true

require "set"

module Games
  class RoundElimination
    NUM_ELIMINATE = 2

    Result = Struct.new(
      :eliminated,
      :sudden_death_players,
      :sudden_death_eliminations_needed,
      keyword_init: true
    )

    def self.resolve(round_stats)
      new(round_stats).resolve
    end

    def initialize(round_stats)
      @stats = round_stats.sort_by { |s| [s[:round_score], s[:latency_sum]] }
    end

    # Walks the leaderboard from the bottom and applies tie-aware elimination.
    def resolve
      active_count = @stats.size
      return Result.new(eliminated: [], sudden_death_players: [], sudden_death_eliminations_needed: 0) if active_count <= 1

      remaining = [NUM_ELIMINATE, active_count - 1].min
      eliminated = []
      sudden_death_players = []
      sudden_death_needed = 0
      processed_ids = Set.new

      while remaining.positive?
        tier = next_tier(processed_ids)
        break if tier.empty?

        tier.each { |entry| processed_ids.add(entry[:player].id) }

        if tier.size > remaining
          sudden_death_players = tier
          sudden_death_needed = remaining
          remaining = 0
        else
          tier.each { |entry| eliminated << entry }
          remaining -= tier.size
        end
      end

      Result.new(
        eliminated: eliminated,
        sudden_death_players: sudden_death_players,
        sudden_death_eliminations_needed: sudden_death_needed
      )
    end

    private

    def next_tier(processed_ids)
      unprocessed = @stats.reject { |entry| processed_ids.include?(entry[:player].id) }
      return [] if unprocessed.empty?

      tier_score = unprocessed.first[:round_score]
      unprocessed.select { |entry| entry[:round_score] == tier_score }
    end
  end
end
