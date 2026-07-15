require "test_helper"

class Api::V1::GamesControllerTest < ActionDispatch::IntegrationTest
  def seed_round_questions(round_number, count: 5)
    count.times do |index|
      Question.create!(
        round_number: round_number,
        text: "Round #{round_number} Question #{index + 1}",
        options: ["A", "B", "C", "D"],
        correct_index: 1,
        time_limit: 30
      )
    end
  end

  test "round answers are available between rounds for the completed round" do
    game = Game.create!
    game.players.create!(name: "Host", is_host: true, ready: true)
    seed_round_questions(1)

    game.update!(
      status: :between_rounds,
      round_number: 1,
      current_question_index: 4,
      last_processed_round: 1,
      question_end_at: nil
    )

    get "/api/v1/games/#{game.code}/round_answers",
        params: { round_number: 1 },
        headers: { "X-Host-Token" => game.host_token }

    assert_response :success
    body = JSON.parse(response.body)
    assert_equal 1, body.dig("data", "round_number")
    assert_equal 5, body.dig("data", "questions").length
    assert_equal "Round 1 Question 1", body.dig("data", "questions", 0, "text")
    assert_equal 1, body.dig("data", "questions", 0, "correct_index")
  end

  test "round answers reject a round that has not finished yet" do
    game = Game.create!
    game.players.create!(name: "Host", is_host: true, ready: true)
    seed_round_questions(1)

    game.update!(
      status: :in_round,
      round_number: 1,
      current_question_index: 2
    )

    get "/api/v1/games/#{game.code}/round_answers",
        params: { round_number: 1 }

    assert_response :unprocessable_entity
  end

  test "round result is hidden from players until the host reveals it" do
    game = Game.create!
    game.players.create!(name: "Host", is_host: true, ready: true)
    game.players.create!(name: "Alice", is_host: false, ready: true)
    seed_round_questions(1)

    game.update!(
      status: :between_rounds,
      round_number: 1,
      current_question_index: 4,
      last_processed_round: 1,
      question_end_at: nil
    )

    get "/api/v1/games/#{game.code}/round_result"

    assert_response :unprocessable_entity
    body = JSON.parse(response.body)
    assert_equal "not_revealed", body.dig("error", "code")

    get "/api/v1/games/#{game.code}/round_result",
        headers: { "X-Host-Token" => game.host_token }

    assert_response :success
    assert RoundResult.exists?(game_id: game.id, round_number: 1)
  end

  test "host start enters countdown before opening the first question" do
    game = Game.create!
    game.players.create!(name: "Host", is_host: true, ready: true)
    game.players.create!(name: "Alice", is_host: false, ready: true)
    (1..4).each { |round| seed_round_questions(round) }

    post "/api/v1/games/#{game.code}/host_start",
         headers: { "X-Host-Token" => game.host_token }

    assert_response :success
    game.reload
    assert_predicate game, :countdown?
    assert_nil game.question_end_at
    assert game.countdown_ends_at.future?

    get "/api/v1/games/#{game.code}/question"
    assert_response :unprocessable_entity
    assert_equal "bad_state", JSON.parse(response.body).dig("error", "code")
  end

  test "state distinguishes pending sudden death from an active sudden death countdown" do
    game = Game.create!
    game.players.create!(name: "Host", is_host: true, ready: true)
    tied = [
      game.players.create!(name: "Alice", is_host: false, ready: true),
      game.players.create!(name: "Bob", is_host: false, ready: true)
    ]
    game.update!(
      status: :sudden_death,
      sudden_death_player_ids: tied.map(&:id),
      sudden_death_attempts: 0,
      question_end_at: nil,
      countdown_ends_at: nil
    )

    get "/api/v1/games/#{game.code}/state"
    pending = JSON.parse(response.body).fetch("data")
    assert_equal false, pending.fetch("sudden_death_active")
    assert_equal false, pending.fetch("countdown_is_sudden_death")

    game.update!(countdown_ends_at: 3.seconds.from_now)
    get "/api/v1/games/#{game.code}/state"
    active = JSON.parse(response.body).fetch("data")
    assert_equal true, active.fetch("sudden_death_active")
    assert_equal true, active.fetch("countdown_is_sudden_death")
  end

  test "case b keeps the clear-last elimination when sudden death eliminates one more player" do
    game = Game.create!
    game.players.create!(name: "Host", is_host: true, ready: true)
    safe = game.players.create!(name: "Safe", is_host: false, ready: true)
    clear_last = game.players.create!(name: "Last", is_host: false, ready: true, eliminated: true)
    survivor = game.players.create!(name: "Survivor", is_host: false, ready: true)
    loser = game.players.create!(name: "Loser", is_host: false, ready: true)
    seed_round_questions(5)
    questions = Question.where(round_number: 5).order(:id).to_a

    Submission.create!(
      game: game,
      player: survivor,
      question: questions.first,
      selected_index: 1,
      correct: true,
      submitted_at: Time.current,
      latency_ms: 100
    )
    game.update!(
      status: :sudden_death,
      round_number: 1,
      current_question_index: 4,
      sudden_death_player_ids: [survivor.id, loser.id],
      sudden_death_attempts: 5,
      question_end_at: 1.second.ago
    )
    RoundResult.create!(
      game: game,
      round_number: 1,
      payload: {
        round: 1,
        round_number: 1,
        leaderboard: [],
        eliminated_names: [clear_last.name],
        next_state: "sudden_death",
        sudden_death_players: [survivor.name, loser.name],
        sudden_death_eliminations_needed: 1
      }
    )

    post "/api/v1/games/#{game.code}/host_next",
         headers: { "X-Host-Token" => game.host_token }

    assert_response :success
    result = RoundResult.find_by!(game: game, round_number: 1)
    assert_equal [clear_last.name, loser.name].sort,
                 result.payload.fetch("eliminated_names").sort
    assert_predicate loser.reload, :eliminated?
    assert_not_predicate survivor.reload, :eliminated?
    assert_not_predicate safe.reload, :eliminated?
  end

  test "sudden death round answers are available after sudden death completes" do
    game = Game.create!
    game.players.create!(name: "Host", is_host: true, ready: true)
    player = game.players.create!(name: "Alice", is_host: false, ready: true)
    seed_round_questions(1)
    seed_round_questions(5)

    sd_question = Question.where(round_number: 5).order(:id).first
    Submission.create!(
      game: game,
      player: player,
      question: sd_question,
      selected_index: 1,
      correct: true,
      latency_ms: 100,
      submitted_at: Time.current
    )

    RoundResult.create!(
      game: game,
      round_number: 1,
      payload: {
        "round" => 1,
        "round_number" => 1,
        "leaderboard" => [{ "name" => "Alice", "round_score" => 5 }],
        "eliminated_names" => [],
        "next_state" => "between_rounds",
        "sudden_death_review_pending" => true
      }
    )

    game.update!(
      status: :between_rounds,
      round_number: 1,
      last_processed_round: 1,
      question_end_at: nil
    )

    get "/api/v1/games/#{game.code}/round_answers",
        params: { round_number: 5 },
        headers: { "X-Host-Token" => game.host_token }

    assert_response :success
    body = JSON.parse(response.body)
    assert_equal 5, body.dig("data", "round_number")
    assert_equal 5, body.dig("data", "questions").length

    get "/api/v1/games/#{game.code}/state"

    assert_response :success
    state = JSON.parse(response.body).fetch("data")
    assert_equal 5, state.fetch("review_round_number")
    assert_equal false, state.fetch("round_result_revealed")
  end

  test "sudden death answers are scoped to the current regular round" do
    game = Game.create!
    game.players.create!(name: "Host", is_host: true, ready: true)
    player = game.players.create!(name: "Alice", is_host: false, ready: true)
    seed_round_questions(2)
    seed_round_questions(5, count: 10)

    old_sudden_death_question = Question.where(round_number: 5).order(:id).first
    Submission.create!(
      game: game,
      player: player,
      question: old_sudden_death_question,
      selected_index: 1,
      correct: true,
      latency_ms: 100,
      submitted_at: Time.current
    )

    game.update!(
      status: :between_rounds,
      round_number: 2,
      last_processed_round: 2,
      question_end_at: nil
    )

    get "/api/v1/games/#{game.code}/round_answers",
        params: { round_number: 5 },
        headers: { "X-Host-Token" => game.host_token }

    assert_response :unprocessable_entity
  end

  test "winner is revealed only when the host finishes from the final leaderboard" do
    game = Game.create!
    game.players.create!(name: "Host", is_host: true, ready: true)
    winner = game.players.create!(name: "Alice", is_host: false, ready: true)
    seed_round_questions(4)
    game.update!(status: :finished, round_number: 4, last_processed_round: 4)
    result = RoundResult.create!(
      game: game,
      round_number: 4,
      payload: {
        "round" => 4,
        "round_number" => 4,
        "leaderboard" => [{ "name" => winner.name, "round_score" => 5 }],
        "eliminated_names" => [],
        "next_state" => "finished"
      }
    )

    get "/api/v1/games/#{game.code}/state"
    assert_equal false, JSON.parse(response.body).dig("data", "winner_revealed")

    post "/api/v1/games/#{game.code}/host_finish",
         headers: { "X-Host-Token" => game.host_token }

    assert_response :success
    assert_equal true, result.reload.payload.fetch("winner_revealed")

    get "/api/v1/games/#{game.code}/state"
    assert_equal true, JSON.parse(response.body).dig("data", "winner_revealed")
  end
end
