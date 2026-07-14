# frozen_string_literal: true

require "test_helper"

class Games::RoundEliminationTest < ActiveSupport::TestCase
  PlayerStub = Struct.new(:id, :eliminated, keyword_init: true)

  def build_stat(id, score, latency)
    {
      player: PlayerStub.new(id: id, eliminated: false),
      name: "Player#{id}",
      round_score: score,
      latency_sum: latency
    }
  end

  test "case a eliminates two players from a three-way bottom tie via sudden death" do
    stats = [
      build_stat(1, 5, 10),
      build_stat(2, 5, 20),
      build_stat(3, 2, 5),
      build_stat(4, 2, 10),
      build_stat(5, 2, 15)
    ]

    result = Games::RoundElimination.resolve(stats)

    assert_equal [], result.eliminated.map { |entry| entry[:name] }.sort
    assert_equal %w[Player3 Player4 Player5], result.sudden_death_players.map { |entry| entry[:name] }.sort
    assert_equal 2, result.sudden_death_eliminations_needed
  end

  test "case b eliminates the clear last player and sudden deaths the tied group above" do
    stats = [
      build_stat(1, 6, 10),
      build_stat(2, 6, 20),
      build_stat(3, 4, 5),
      build_stat(4, 4, 10),
      build_stat(5, 1, 5)
    ]

    result = Games::RoundElimination.resolve(stats)

    assert_equal ["Player5"], result.eliminated.map { |entry| entry[:name] }
    assert_equal %w[Player3 Player4], result.sudden_death_players.map { |entry| entry[:name] }.sort
    assert_equal 1, result.sudden_death_eliminations_needed
  end

  test "two clear bottom places are eliminated immediately" do
    stats = [
      build_stat(1, 8, 10),
      build_stat(2, 6, 20),
      build_stat(3, 4, 5),
      build_stat(4, 2, 10),
      build_stat(5, 1, 5)
    ]

    result = Games::RoundElimination.resolve(stats)

    assert_equal %w[Player4 Player5], result.eliminated.map { |entry| entry[:name] }.sort
    assert_equal [], result.sudden_death_players
    assert_equal 0, result.sudden_death_eliminations_needed
  end
  test "case c eliminates the only clear last player when two players remain" do
    stats = [
      build_stat(1, 8, 10),
      build_stat(2, 1, 5)
    ]

    result = Games::RoundElimination.resolve(stats)

    assert_equal ["Player2"], result.eliminated.map { |entry| entry[:name] }
    assert_empty result.sudden_death_players
    assert_equal 0, result.sudden_death_eliminations_needed
  end

  test "case d does not eliminate when only one player is active" do
    result = Games::RoundElimination.resolve([build_stat(1, 8, 10)])

    assert_empty result.eliminated
    assert_empty result.sudden_death_players
    assert_equal 0, result.sudden_death_eliminations_needed
  end
end
