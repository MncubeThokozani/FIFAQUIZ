# app/controllers/api/v1/games_controller.rb
module Api
  module V1
    class GamesController < ApplicationController
      before_action :find_game, except: :create
      before_action :require_host!, only: [ :host_start, :host_next, :host_finish ]

      # POST /api/v1/games
      def create
        host_name = params.require(:host_name)
        game = ::Game.create!
        host = game.players.create!(name: host_name, is_host: true, ready: true)
        ok({ code: game.code, host_token: game.host_token, host_player_id: host.id }, status: :created)
      end

      # GET /api/v1/games/:code/state
      # Safe public state (no answers/scores mid-round)
      def state
        ensure_countdown_completed!
        players = @game.players.order(:created_at).map { |p| { name: p.name, eliminated: p.eliminated, is_host: p.is_host, ready: (p.respond_to?(:ready) ? p.ready : false) } }
        time_remaining_ms = if @game.question_end_at
          [ (@game.question_end_at - Time.current) * 1000, 0 ].max.to_i
        else
          0
        end

        sd_participants = if @game.respond_to?(:sudden_death_player_ids) && @game.sudden_death? && @game.sudden_death_player_ids.present?
          ids = Array(@game.sudden_death_player_ids)
          @game.players.where(id: ids).order(:created_at).pluck(:id, :name).map { |id, name| { id: id, name: name } }
        else
          []
        end

        round_result = RoundResult.find_by(
          game_id: @game.id,
          round_number: @game.round_number
        )
        round_result_revealed = round_result.present? &&
          !sudden_death_review_pending?(round_result)
        winner_revealed = round_result.present? &&
          ActiveModel::Type::Boolean.new.cast(round_result.payload["winner_revealed"]) == true
        sudden_death_active = @game.sudden_death? && (
          @game.countdown_ends_at.present? ||
          @game.question_end_at.present? ||
          @game.sudden_death_attempts.to_i.positive?
        )

        ok({
          status: @game.status,
          round_number: @game.round_number,
          current_question_index: @game.current_question_index,
          time_remaining_ms: time_remaining_ms,
          countdown_ends_at: @game.countdown_ends_at&.iso8601(3),
          countdown_is_sudden_death: @game.sudden_death? && @game.countdown_ends_at.present?,
          round_result_revealed: round_result_revealed,
          winner_revealed: winner_revealed,
          sudden_death_active: sudden_death_active,
          players: players,
          sudden_death_participants: sd_participants,
          review_round_number: review_round_number
        })
      end

      # POST /api/v1/games/:code/join
      def join
        name = params.require(:name).to_s.strip        
        # Validation checks
        if @game.players.where(is_host: false).count >= Game::MAX_NON_HOST_PLAYERS
          return render_api_error(code: "full", message: "Game is full", status: 422)
        end

        if @game.players.exists?(name: name)
          return render_api_error(code: "name_taken", message: "Name already in use", status: 422)
        end

        unless @game.lobby?
          return render_api_error(code: "bad_state", message: "Join only in lobby", status: 422)
        end

        # Create the player (auto-ready by default for non-hosts)
        player = @game.players.create!(name: name, is_host: false, ready: true)

        # Broadcast player joined event
        broadcast(:player_joined, { name: player.name })

        # If all non-host players are present and ready, inform host UI (parity with previous /ready)
        non_hosts = @game.players.where(is_host: false)
        all_ready = non_hosts.exists? && non_hosts.where(ready: true).count == non_hosts.count
        broadcast(:all_ready, {}) if all_ready

        ok({ player_id: player.id, reconnect_token: player.reconnect_token })
      end

      # POST /api/v1/games/:code/rename
      def rename
        return render_api_error(code: "bad_state", message: "Rename only in lobby", status: 422) unless @game.lobby?
        player_id = params.require(:player_id).to_i
        token     = params.require(:reconnect_token)
        new_name  = params.require(:name).to_s.strip

        player = @game.players.find(player_id)
        return render_api_error(code: "auth", message: "Bad token", status: 403) unless player.reconnect_token == token
        return render_api_error(code: "name_taken", message: "Name already in use", status: 422) if @game.players.where.not(id: player.id).exists?(name: new_name)

        old_name = player.name
        player.update!(name: new_name)
        broadcast(:player_renamed, { old_name: old_name, new_name: new_name })
        ok({ renamed: true })
      end

      # POST /api/v1/games/:code/ready
      def ready
        return render_api_error(code: "bad_state", message: "Ready only in lobby", status: 422) unless @game.lobby?
        player_id = params.require(:player_id).to_i
        token     = params.require(:reconnect_token)
        ready_val = ActiveModel::Type::Boolean.new.cast(params.require(:ready))

        player = @game.players.find(player_id)
        return render_api_error(code: "auth", message: "Bad token", status: 403) unless player.reconnect_token == token

        player.update!(ready: ready_val) if player.respond_to?(:ready)
        broadcast(:player_ready, { name: player.name, ready: ready_val })

        # If all non-host players are present and ready, inform host UI
        non_hosts = @game.players.where(is_host: false)
        all_ready = non_hosts.exists? && non_hosts.where(ready: true).count == non_hosts.count
        broadcast(:all_ready, {}) if all_ready

        ok({ ready: ready_val })
      end

      # POST /api/v1/games/:code/host_start
      def host_start
        return render_api_error(code: "bad_state", message: "Not in lobby", status: 422) unless @game.lobby?

        # Validate exactly 5 questions per round (now 4 normal rounds)
        unless (1..4).all? { |r| Question.where(round_number: r).count == 5 }
          return render_api_error(code: "bad_setup", message: "Each round must have exactly 5 questions", status: 422)
        end

        @game.update!(round_number: 1, current_question_index: 0)
        begin_countdown!(mode: :normal)
      end

      # POST /api/v1/games/:code/host_next
      def host_next
        if @game.countdown?
          return render_api_error(code: "bad_state", message: "Countdown in progress", status: 422)
        end

        unless @game.in_round? || @game.between_rounds? || @game.sudden_death?
          return render_api_error(code: "bad_state", message: "Not in round or between rounds", status: 422)
        end

        # Sudden death flow
        return handle_sudden_death_next if @game.sudden_death?

        if @game.in_round?
          if @game.current_question_index >= 4
            # end of round
            @game.update!(status: :between_rounds, question_end_at: nil, last_processed_round: @game.round_number)
            broadcast(:round_ended, { round_number: @game.round_number })
            broadcast_state_changed!
            ok({ round_ended: true, round_number: @game.round_number })
          else
            @game.increment!(:current_question_index)
            start_current_question!
            broadcast_state_changed!
            ok({ advanced: true, index: @game.current_question_index })
          end
        else
          # between_rounds -> next round with countdown
          @game.update!(
            current_question_index: 0,
            round_number: @game.round_number + 1,
            question_end_at: nil
          )
          broadcast(:next_round_started, { round_number: @game.round_number })
          begin_countdown!(mode: :normal)
        end
      end

      # POST /api/v1/games/:code/submit
      def submit
        player_id = params.require(:player_id).to_i
        token     = params.require(:reconnect_token)
        choice    = params.require(:selected_index).to_i

        player = @game.players.find(player_id)
        return render_api_error(code: "auth", message: "Bad token", status: 403) unless player.reconnect_token == token
        return render_api_error(code: "eliminated", message: "Player eliminated", status: 422) if player.eliminated?
        return render_api_error(code: "host", message: "Host cannot submit", status: 422) if player.is_host?
        return render_api_error(code: "closed", message: "Question closed", status: 422) if @game.question_end_at.blank? || Time.current > @game.question_end_at

        # During sudden death, only participants may submit
        if @game.sudden_death?
          sd_ids = Array(@game.sudden_death_player_ids)
          unless sd_ids.include?(player.id)
            return render_api_error(code: "not_participant", message: "Not in sudden death", status: 422)
          end
        end

        q = current_question
        opened_at    = @question_opened_at || (@game.question_end_at - q.time_limit.seconds)
        submitted_at = Time.current
        latency_ms   = ((submitted_at - opened_at) * 1000).to_i

        Submission.create_with(
          selected_index: choice,
          submitted_at: submitted_at,
          latency_ms: latency_ms,
          correct: (choice == q.correct_index)
        ).find_or_create_by!(game: @game, player:, question: q)

        ok({ accepted: true })
      end

      # GET /api/v1/games/:code/question
      def question
        ensure_countdown_completed!

        if countdown_active?
          return render_api_error(code: "bad_state", message: "Countdown in progress", status: 422)
        end

        return render_api_error(code: "bad_state", message: "No open question", status: 422) unless (@game.in_round? || @game.sudden_death?) && @game.question_end_at.present? && Time.current < @game.question_end_at
        q = current_question
        return render_api_error(code: "not_found", message: "Question not found", status: 404) unless q
        ok({
          round_number: (@game.sudden_death? ? 5 : @game.round_number),
          index: @game.current_question_index,
          text: q.text,
          options: q.options,
          ends_at: @game.question_end_at.iso8601(3)
        })
      end

      # GET /api/v1/games/:code/me
      def me
        player_id = params.require(:player_id).to_i
        token     = params.require(:reconnect_token)
        player    = @game.players.find(player_id)
        return render_api_error(code: "auth", message: "Bad token", status: 403) unless player.reconnect_token == token
        ok({ name: player.name, eliminated: player.eliminated, is_host: player.is_host, total_score: player.total_score })
      end

      # GET /api/v1/games/:code/round_result
      # Returns persisted round results for everyone. Creating/revealing a new result
      # requires a valid host token so players cannot trigger the leaderboard early.
      def round_result
        round = @game.round_number
        existing = RoundResult.find_by(game_id: @game.id, round_number: round)
        if existing
          if sudden_death_review_pending?(existing)
            token = request.headers["X-Host-Token"].to_s
            unless token.present? && token == @game.host_token
              return render_api_error(code: "not_revealed", message: "Leaderboard not revealed yet", status: 422)
            end

            clear_sudden_death_review_pending!(existing)
          end

          return ok(normalized_round_result_payload(existing, round))
        end

        unless @game.between_rounds?
          return render_api_error(code: "bad_state", message: "Not between rounds", status: 422)
        end

        token = request.headers["X-Host-Token"].to_s
        unless token.present? && token == @game.host_token
          return render_api_error(code: "not_revealed", message: "Leaderboard not revealed yet", status: 422)
        end

        rr = nil

        ActiveRecord::Base.transaction do
          @game.lock!

          # Idempotency: another request may have created the result while we waited.
          if (existing = RoundResult.find_by(game_id: @game.id, round_number: round))
            return ok(normalized_round_result_payload(existing, round))
          end

          qs = questions_for_round(round)

          players = @game.players.where(is_host: false)
          active  = players.where(eliminated: false)

          # Compute round-only scores (points) and tie-break by total latency_ms
          round_stats = active.map do |p|
            rel = Submission.where(game: @game, player: p, question: qs)
            score = rel.where(correct: true).joins(:question).sum("questions.points")
            latency_sum = rel.where(correct: true).sum(:latency_ms)
            { player: p, name: p.name, round_score: score, latency_sum: latency_sum }
          end

          # Guard: if there are no active players, create an empty result and return
          if round_stats.empty?
            Rails.logger.warn("round_result: no active players for game=#{@game.id} round=#{round}")
            payload = {
              round: round,
              round_number: round,
              leaderboard: [],
              eliminated_names: [],
              next_state: @game.status.to_s,
              sudden_death_players: []
            }
            rr = RoundResult.create!(game: @game, round_number: round, payload: payload)
            return ok(payload)
          end

          # Eliminate the two lowest scorers for the round. Ties at the bottom of
          # the leaderboard trigger sudden death among the tied group only.
          eliminated_names = []
          next_state = :between_rounds
          sd_player_names = []
          sd_eliminations_needed = 0

          elimination = Games::RoundElimination.resolve(round_stats)

          elimination.eliminated.each do |entry|
            player = entry[:player]
            next if player.eliminated?

            player.update!(eliminated: true)
            eliminated_names << entry[:name]
          end

          if elimination.sudden_death_players.any?
            next_state = :sudden_death
            sd_ids = elimination.sudden_death_players.map { |entry| entry[:player].id }
            sd_eliminations_needed = elimination.sudden_death_eliminations_needed
            @game.update!(
              sudden_death_player_ids: sd_ids,
              current_question_index: 0,
              question_end_at: nil,
              sudden_death_attempts: 0,
              sudden_death_started_at: nil
            )
            sd_player_names = @game.players.where(id: sd_ids).order(:created_at).pluck(:name)
          end

          # If only one active non-host remains, finish game
          remaining = players.where(eliminated: false).count
          next_state = :finished if remaining <= 1

          # persist canonical state update on game
          @game.update!(status: next_state, last_processed_round: round)

          # Build leaderboard
          leaderboard = round_stats.sort_by { |s| [ -s[:round_score], s[:latency_sum] ] }
                                   .map { |s| { name: s[:name], round_score: s[:round_score] } }

          payload = {
            round: round,
            round_number: round,
            leaderboard: leaderboard,
            eliminated_names: eliminated_names,
            next_state: next_state.to_s,
            sudden_death_players: sd_player_names,
            sudden_death_eliminations_needed: (next_state == :sudden_death ? sd_eliminations_needed : nil)
          }

          rr = RoundResult.create!(game: @game, round_number: round, payload: payload)
          broadcast_state_changed!

          # Return canonical response (inside transaction). Transaction will commit if no errors.
          return ok({
            round: rr.payload["round"],
            round_number: rr.payload["round_number"],
            leaderboard: rr.payload["leaderboard"],
            eliminated_names: rr.payload["eliminated_names"],
            next_state: rr.payload["next_state"],
            sudden_death_players: rr.payload["sudden_death_players"] || []
          })
        end
      end

      # GET /api/v1/games/:code/round_answers
      def round_answers
        round = resolve_round_for_answers
        unless round
          return render_api_error(code: "bad_state", message: "Round answers are only available for completed rounds", status: 422)
        end

        questions = questions_for_round(round)
        answers = questions.each_with_index.map do |q, index|
          options = Array(q.options)
          correct_index = q.correct_index.to_i

          {
            round: round,
            index: index,
            text: q.text,
            options: options,
            correct_index: correct_index,
            correct_answer: options[correct_index].to_s
          }
        end

        ok({ round_number: round, questions: answers })
      end

      # POST /api/v1/games/:code/host_finish
      def host_finish
        return render_api_error(code: "bad_state", message: "Game is not finished", status: 422) unless @game.finished?

        @game.update!(status: :finished, question_end_at: nil)
        round_result = RoundResult.find_by(game_id: @game.id, round_number: @game.round_number)
        if round_result
          round_result.update!(payload: round_result.payload.merge("winner_revealed" => true))
        end

        winner = @game.players.where(is_host: false, eliminated: false).first
        broadcast(:game_finished, { winner: winner&.name })
        broadcast_state_changed!
        ok({ finished: true, winner: winner&.name })
      end

      # GET /api/v1/games/:code/results
      def results
        return render_api_error(code: "bad_state", message: "Not finished", status: 422) unless @game.finished?

        answers = Question.order(:round_number, :id).map do |q|
          { round: q.round_number, text: q.text, correct_index: q.correct_index }
        end
        players = @game.players.where(is_host: false)
        remaining = players.where(eliminated: false).pluck(:name)
        winner = remaining.first
        ok({ winner: winner, answers: answers })
      end

      private

      def find_game
        @game = Game.find_by!(code: params[:code])
      end

      def require_host!
        token = request.headers["X-Host-Token"].to_s
        render_api_error(code: "auth", message: "Host token required", status: 403) and return unless token.present? && token == @game.host_token
      end

      def normalized_round_result_payload(round_result, round)
        payload = round_result.payload.deep_symbolize_keys
        {
          round: round,
          round_number: round,
          leaderboard: payload[:leaderboard] || [],
          eliminated_names: payload[:eliminated_names] || [],
          next_state: (payload[:next_state] || @game.status).to_s,
          sudden_death_players: payload[:sudden_death_players] || [],
          sudden_death_participants: payload[:sudden_death_participants] || payload[:sudden_death_players] || []
        }
      end

      def resolve_round_for_answers
        requested_round = positive_integer_param(:round_number) || positive_integer_param(:round)

        if requested_round == 5 && sudden_death_answers_available?
          return 5
        end

        # After a round ends the game sits in between_rounds with round_number set
        # to the round that just finished. This is the canonical review window.
        if @game.between_rounds?
          completed_round = @game.round_number
          round = requested_round || completed_round
          return round if round.positive? && round <= completed_round && questions_for_round(round).exists?

          return nil
        end

        completed_round_for_answers
      end

      def completed_round_for_answers
        requested_round = positive_integer_param(:round_number) || positive_integer_param(:round)

        if requested_round
          return requested_round if round_answers_available?(requested_round)
          return nil
        end

        completed_round = default_completed_round_for_answers
        return nil unless completed_round && round_answers_available?(completed_round)

        completed_round
      end

      def default_completed_round_for_answers
        last_processed_round = @game.last_processed_round.to_i
        current_round = @game.round_number.to_i

        completed_round = if @game.between_rounds? || @game.sudden_death? || @game.finished?
          [last_processed_round, current_round].max
        elsif @game.in_round?
          [last_processed_round, current_round - 1].max
        else
          0
        end

        completed_round.positive? ? completed_round : nil
      end

      def round_answers_available?(round)
        round = round.to_i
        return false unless round.positive?

        return sudden_death_answers_available? if round == 5

        last_processed_round = @game.last_processed_round.to_i
        current_round = @game.round_number.to_i
        max_completed_round = if @game.between_rounds? || @game.sudden_death? || @game.finished?
          [last_processed_round, current_round].max
        elsif @game.in_round?
          [last_processed_round, current_round - 1].max
        else
          0
        end

        round <= max_completed_round && questions_for_round(round).exists?
      end

      def positive_integer_param(key)
        value = params[key]
        return nil if value.blank?

        parsed = Integer(value)
        parsed.positive? ? parsed : nil
      rescue ArgumentError, TypeError
        nil
      end

      def current_question
        if @game.sudden_death?
          sd_scope = Question.where(round_number: 5).order(:id)
          group_size = 5
          round_index = [[@game.round_number.to_i - 1, 0].max, 3].min
          group_start = round_index * group_size
          sd_count = sd_scope.count
          return nil if sd_count < group_start + 1
          base = (@game.respond_to?(:sd_offset) ? @game.sd_offset.to_i : 0) % group_size
          question_index = (@game.current_question_index || 0) % group_size
          idx = group_start + ((base + question_index) % group_size)
          sd_scope.offset(idx).first
        else
          Question.where(round_number: @game.round_number).order(:id).offset(@game.current_question_index || 0).first
        end
      end

      def questions_for_round(round)
        scope = Question.where(round_number: round).order(:id)
        return scope.limit(5) if (1..4).cover?(round.to_i)

        if round.to_i == 5
          group_size = 5
          round_index = [[@game.round_number.to_i - 1, 0].max, 3].min
          group_start = round_index * group_size
          return scope.offset(group_start).limit(group_size)
        end

        scope
      end

      SUDDEN_DEATH_ROUND_NUMBER = 5

      def sudden_death_question_ids
        questions_for_round(SUDDEN_DEATH_ROUND_NUMBER).pluck(:id)
      end

      def sudden_death_answers_available?
        return false unless @game.between_rounds? || @game.finished?
        return false if @game.sudden_death?

        sd_ids = sudden_death_question_ids
        return false if sd_ids.empty?

        Submission.where(game: @game, question_id: sd_ids).exists?
      end

      def sudden_death_review_pending?(round_result = nil)
        round_result ||= RoundResult.find_by(game_id: @game.id, round_number: @game.round_number)
        return false unless round_result

        ActiveModel::Type::Boolean.new.cast(round_result.payload["sudden_death_review_pending"])
      end

      def clear_sudden_death_review_pending!(round_result)
        return unless sudden_death_review_pending?(round_result)

        round_result.update!(payload: round_result.payload.merge("sudden_death_review_pending" => false))
        broadcast_state_changed!
      end

      def review_round_number
        round_result = RoundResult.find_by(game_id: @game.id, round_number: @game.round_number)

        if sudden_death_review_pending?(round_result) && sudden_death_answers_available?
          return SUDDEN_DEATH_ROUND_NUMBER
        end

        if @game.between_rounds? && round_result.nil? && @game.round_number.to_i.positive?
          return @game.round_number
        end

        nil
      end

      def start_current_question!
        Games::QuestionLauncher.new(@game).start_current_question!
      end

      def begin_countdown!(mode: :normal)
        ends_at = COUNTDOWN_SECONDS.seconds.from_now
        updates = { countdown_ends_at: ends_at, question_end_at: nil }
        updates[:status] = :countdown if mode == :normal
        updates[:sudden_death_started_at] = Time.current if mode == :sudden_death

        @game.update!(updates)

        payload = {
          round_number: mode == :sudden_death ? 5 : @game.round_number,
          is_sudden_death: mode == :sudden_death,
          ends_at: ends_at.iso8601(3),
          seconds: COUNTDOWN_SECONDS
        }

        broadcast(:countdown_started, payload)
        broadcast_state_changed!
        OpenQuestionAfterCountdownJob.set(wait: COUNTDOWN_SECONDS.seconds).perform_later(@game.id, mode.to_s)

        ok({
          countdown_started: true,
          round_number: payload[:round_number],
          is_sudden_death: payload[:is_sudden_death],
          ends_at: payload[:ends_at],
          seconds: COUNTDOWN_SECONDS
        })
      end

      def countdown_active?
        @game.countdown_ends_at.present? && Time.current < @game.countdown_ends_at
      end

      def countdown_overdue?
        return false unless @game.countdown_ends_at.present?
        return false if Time.current < @game.countdown_ends_at
        return false if @game.question_end_at.present? && Time.current < @game.question_end_at

        true
      end

      def ensure_countdown_completed!
        return unless countdown_overdue?

        mode = @game.sudden_death? ? "sudden_death" : "normal"
        Games::CountdownCompletion.new(@game, mode: mode).call
        @game.reload
      end

      COUNTDOWN_SECONDS = 3

  # Sudden-death driver: uses Round 5 questions and eliminates per rules
      def handle_sudden_death_next
        participants = Array(@game.sudden_death_player_ids).map(&:to_i).uniq
        players = participants.map { |pid| @game.players.find_by(id: pid, is_host: false) }.compact

        # If no participants, end SD
        if players.empty?
          @game.update!(status: :between_rounds, question_end_at: nil, sudden_death_player_ids: [], sudden_death_attempts: 0, sudden_death_started_at: nil)
          return ok({ sudden_death_ended: true, reason: "no_participants" })
        end

        # SD question pool (round_number = 5), grouped by the triggering round
        sd_questions = Question.where(round_number: 5).order(:id).to_a
        group_size = 5
        round_index = [[@game.round_number.to_i - 1, 0].max, 3].min
        group_start = round_index * group_size
        group_questions = sd_questions[group_start, group_size] || []
        if group_questions.empty?
          Rails.logger.error("handle_sudden_death_next: no SD questions configured for game=#{@game.id} round=#{@game.round_number}")
          @game.update!(status: :between_rounds, question_end_at: nil, sudden_death_player_ids: [], sudden_death_attempts: 0, sudden_death_started_at: nil)
          return ok({ sudden_death_ended: true, reason: "no_sd_questions" })
        end

        attempts = @game.sudden_death_attempts || 0

        # Case 1: Question currently open and active
        if @game.question_end_at.present? && Time.current < @game.question_end_at
          return ok({ sudden_death_in_progress: true, attempt: attempts })
        end

        # Case 2: Question just finished or first call
        if attempts < group_questions.size
          if attempts == 0 && !countdown_active?
            return begin_countdown!(mode: :sudden_death)
          end

          return ok({ countdown_in_progress: true }) if countdown_active?

          @game.update!(current_question_index: attempts) if @game.current_question_index != attempts
          @game.increment!(:sudden_death_attempts)
          start_current_question!
          
          new_attempts = @game.reload.sudden_death_attempts
          return ok({ 
            sudden_death_continue: true, 
            attempt: new_attempts,
            question_index: @game.current_question_index 
          })
        end

        # Case 3: All attempts exhausted - time to eliminate
        used_questions = group_questions
        used_q_ids = used_questions.map(&:id)

        if used_q_ids.empty?
          Rails.logger.warn("handle_sudden_death_next: no used SD questions for game=#{@game.id}")
          @game.update!(status: :between_rounds, question_end_at: nil, sudden_death_player_ids: [], sudden_death_attempts: 0, sudden_death_started_at: nil)
          return ok({ sudden_death_ended: true, reason: "no_used_questions" })
        end

        # Aggregate per-player stats across all 3 questions
        stats = participants.each_with_object({}) do |pid, acc|
          acc[pid] = { correct_count: 0, latency_sum: 0 }
        end

        submissions = Submission.where(game: @game, question_id: used_q_ids, player_id: participants)
        submissions.where(correct: true).each do |s|
          stats[s.player_id][:correct_count] += 1
          stats[s.player_id][:latency_sum] += (s.latency_ms || 0)
        end

        Rails.logger.info("SD aggregate stats game=#{@game.id} stats=#{stats.inspect}")

        # Find the worst performers and eliminate as many as the tie requires.
        round_result = RoundResult.find_by(game_id: @game.id, round_number: @game.round_number)
        eliminations_needed = round_result&.payload&.dig("sudden_death_eliminations_needed").to_i
        eliminations_needed = 1 if eliminations_needed < 1
        eliminations_needed = [eliminations_needed, participants.size - 1].min

        ranked_pids = participants.sort_by do |pid|
          stats_value = stats[pid]
          [stats_value[:correct_count], -stats_value[:latency_sum], pid]
        end

        loser_ids = ranked_pids.first(eliminations_needed)

        if loser_ids.any?
          losers = loser_ids.map { |pid| @game.players.find(pid) }.compact
          
          # Check if only 1 player will remain after elimination
          remaining_after_elimination = @game.players.where(is_host: false, eliminated: false).where.not(id: loser_ids).count
          next_status = remaining_after_elimination <= 1 ? :finished : :between_rounds
          
          ActiveRecord::Base.transaction do
            losers.each { |loser| loser.update!(eliminated: true) }
            @game.update!(
              status: next_status, 
              question_end_at: nil, 
              sudden_death_player_ids: [], 
              sudden_death_attempts: 0, 
              sudden_death_started_at: nil
            )
          end

          eliminated_names = losers.map(&:name)

          # Update the existing RoundResult to reflect the SD elimination
            # This ensures round_result endpoint returns fresh data after SD completes
            if round_result
              updated_payload = round_result.payload.deep_dup
              previously_eliminated = Array(updated_payload["eliminated_names"])
              updated_payload["eliminated_names"] = (previously_eliminated + eliminated_names).uniq
              participants = Array(updated_payload["sudden_death_players"])
              updated_payload["sudden_death_participants"] = participants if participants.any?
              updated_payload["sudden_death_players"] = []
              updated_payload["sudden_death_eliminations_needed"] = nil
              updated_payload["next_state"] = next_status.to_s
              updated_payload["sudden_death_review_pending"] = true
              round_result.update!(payload: updated_payload)
            end
          
          broadcast(:sudden_death_eliminated, { names: eliminated_names, name: eliminated_names.first })
          broadcast_state_changed!
          
          unless next_status == :finished
            # Game continues - broadcast updated round result without SD info
            broadcast(:sudden_death_complete, { 
              eliminated: eliminated_names,
              round_number: @game.round_number
            })
          end
          
          return ok({ 
            sudden_death_ended: true, 
            eliminated: eliminated_names, 
            reason: "aggregate",
            next_status: next_status.to_s 
          })
        else
          # Fallback: no clear loser
          @game.update!(status: :between_rounds, question_end_at: nil, sudden_death_player_ids: [], sudden_death_attempts: 0, sudden_death_started_at: nil)
          return ok({ sudden_death_ended: true, reason: "no_clear_loser" })
        end
      end

      def broadcast(type, payload)
        game_broadcaster.publish(type, payload)
      end

      def broadcast_state_changed!
        game_broadcaster.state_changed!
      end

      def game_broadcaster
        @game_broadcaster ||= Games::Broadcaster.new(@game)
      end
    end
  end
end
