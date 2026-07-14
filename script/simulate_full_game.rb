#!/usr/bin/env ruby
# frozen_string_literal: true

# Simulates a full 8-player FIFA Quiz game via the local API until one winner remains.
# Usage: bundle exec rails runner script/simulate_full_game.rb

require "json"
require "net/http"
require "uri"

API_BASE = ENV.fetch("SIM_API_BASE", "http://127.0.0.1:3001")
PLAYER_COUNT = 8
COUNTDOWN_WAIT = 4.0

def api_request(method, path, body: nil, headers: {})
  uri = URI.join(API_BASE, path)
  http = Net::HTTP.new(uri.host, uri.port)
  request =
    case method
    when :get then Net::HTTP::Get.new(uri)
    when :post then Net::HTTP::Post.new(uri)
    else raise "Unsupported method: #{method}"
    end

  request["Content-Type"] = "application/json"
  request["Accept"] = "application/json"
  headers.each { |key, value| request[key] = value }
  request.body = JSON.generate(body) if body

  response = http.request(request)
  parsed = JSON.parse(response.body) rescue { "raw" => response.body }
  data = parsed["data"] || parsed

  unless response.is_a?(Net::HTTPSuccess)
    raise "#{method.upcase} #{path} failed (#{response.code}): #{parsed}"
  end

  data
rescue StandardError
  raise
end

def log(message)
  puts "[#{Time.now.strftime('%H:%M:%S')}] #{message}"
end

def wait_for_countdown
  sleep COUNTDOWN_WAIT
end

def current_question_record(game)
  game = game.reload
  if game.sudden_death?
    sd_scope = Question.where(round_number: 5).order(:id)
    group_size = 5
    round_index = [[game.round_number.to_i - 1, 0].max, 3].min
    group_start = round_index * group_size
    base = (game.sd_offset || 0) % group_size
    question_index = (game.current_question_index || 0) % group_size
    idx = group_start + ((base + question_index) % group_size)
    sd_scope.offset(idx).first
  else
    Question.where(round_number: game.round_number).order(:id).offset(game.current_question_index || 0).first
  end
end

def active_players(game)
  game.players.where(is_host: false, eliminated: false).order(:created_at)
end

def chosen_answer_index(player_number, question)
  # Spread scores so eliminations happen naturally instead of endless all-tie rounds.
  correct = question.correct_index
  wrong = [0, 1, 2, 3].find { |idx| idx != correct }
  ((player_number + question.id) % 3).zero? ? correct : wrong
end

def submit_answers_for_open_question(game, players)
  question = current_question_record(game)
  return 0 unless question

  submitted = 0
  sd_ids = Array(game.sudden_death_player_ids).map(&:to_i)

  players.each_with_index do |player, index|
    next if player.eliminated?
    next if game.sudden_death? && !sd_ids.include?(player.id)

    begin
      api_request(
        :post,
        "/api/v1/games/#{game.code}/submit",
        body: {
          player_id: player.id,
          reconnect_token: player.reconnect_token,
          selected_index: chosen_answer_index(index + 1, question)
        }
      )
      submitted += 1
    rescue StandardError => e
      log "    Skipped submit for #{player.name}: #{e.message}"
    end
  end

  submitted
end

def close_open_question!(game)
  return unless game.question_end_at.present? && Time.current < game.question_end_at

  game.update!(question_end_at: 1.second.ago)
end

def poll_until_question_ready(code, max_attempts: 20)
  max_attempts.times do
    begin
      return api_request(:get, "/api/v1/games/#{code}/question")
    rescue StandardError
      sleep 0.5
    end
  end
  raise "Question never became available for game #{code}"
end

def host_next(code, host_token)
  api_request(:post, "/api/v1/games/#{code}/host_next", headers: { "X-Host-Token" => host_token })
end

def reveal_round_result(code, host_token)
  api_request(:get, "/api/v1/games/#{code}/round_result", headers: { "X-Host-Token" => host_token })
end

def handle_host_next_result(result, code, host_token, game, counters)
  if result["countdown_started"]
    log "  Countdown started for #{result['is_sudden_death'] ? 'sudden death' : "round #{result['round_number']}"}"
    wait_for_countdown
    return
  end

  if result["countdown_in_progress"]
    wait_for_countdown
    return
  end

  if result["round_ended"]
    counters[:rounds] += 1
    rr = reveal_round_result(code, host_token)
    log "  Round #{result['round_number']} ended"
    log "  Leaderboard: #{rr['leaderboard']&.map { |e| "#{e['name']}:#{e['round_score']}" }.join(', ')}"
    log "  Eliminated: #{rr['eliminated_names']}"
    log "  Next state: #{rr['next_state']}"
    if rr["sudden_death_players"]&.any?
      counters[:sd] += 1
      log "  Sudden death participants: #{rr['sudden_death_players'].join(', ')}"
    end
    return
  end

  if result["sudden_death_ended"]
    counters[:sd] += 1 unless counters[:sd_ended_logged]
    counters[:sd_ended_logged] = true
    log "  Sudden death ended. Eliminated: #{result['eliminated']}. Next: #{result['next_status']}"
    if result["next_status"] == "between_rounds"
      rr = reveal_round_result(code, host_token)
      log "  Post-SD survivors: #{active_players(game.reload).pluck(:name).join(', ')}"
    end
    counters[:sd_ended_logged] = false
  end
end

# --- Setup game ---
log "Creating game with host..."
create = api_request(:post, "/api/v1/games", body: { host_name: "SimHost" })
code = create["code"]
host_token = create["host_token"]
game = Game.find_by!(code: code)

log "Game code: #{code}"

PLAYER_COUNT.times do |index|
  join = api_request(:post, "/api/v1/games/#{code}/join", body: { name: "Player#{index + 1}" })
  log "Joined Player#{index + 1}"
end

log "Starting game (countdown)..."
api_request(:post, "/api/v1/games/#{code}/host_start", headers: { "X-Host-Token" => host_token })
wait_for_countdown
game.reload
log "Game status after countdown: #{game.status}"

counters = { rounds: 0, sd: 0, questions: 0, sd_ended_logged: false }
max_steps = 300
step = 0

while game.reload.status != "finished" && step < max_steps
  step += 1
  status = game.status
  active = active_players(game).count
  log "Step #{step}: status=#{status}, round=#{game.round_number}, q_index=#{game.current_question_index}, active=#{active}"

  if active <= 1 && status != "finished"
    game.update!(status: :finished)
    break
  end

  case status
  when "countdown"
    wait_for_countdown
  when "between_rounds"
    result = host_next(code, host_token)
    handle_host_next_result(result, code, host_token, game, counters)
  when "in_round", "sudden_death"
    if game.question_end_at.blank? || Time.current >= game.question_end_at
      result = host_next(code, host_token)
      handle_host_next_result(result, code, host_token, game, counters)
      next
    end

    question = poll_until_question_ready(code)
    submitted = submit_answers_for_open_question(game, active_players(game))
    counters[:questions] += 1
    log "  Q#{question['index'] + 1} (round #{question['round_number']}): #{submitted} answers submitted"

    close_open_question!(game)
    result = host_next(code, host_token)

    if result["sudden_death_in_progress"]
      close_open_question!(game)
      result = host_next(code, host_token)
    end

    handle_host_next_result(result, code, host_token, game, counters)
  else
    raise "Unhandled status: #{status}"
  end
end

game.reload
winner = game.players.where(is_host: false, eliminated: false).first

log "=" * 60
log "GAME COMPLETE"
log "Status: #{game.status}"
log "Rounds played: #{counters[:rounds]}"
log "Questions answered: #{counters[:questions]}"
log "Sudden death rounds: #{counters[:sd]}"
log "Winner: #{winner&.name || 'NONE'}"
log "Eliminated: #{game.players.where(is_host: false, eliminated: true).pluck(:name).join(', ')}"
log "Survivors: #{game.players.where(is_host: false, eliminated: false).pluck(:name).join(', ')}"
log "=" * 60

if game.status != "finished" || active_players(game).count != 1
  warn "FAILED: Expected finished status with exactly 1 survivor (status=#{game.status}, active=#{active_players(game).count})"
  exit 1
end

exit 0
