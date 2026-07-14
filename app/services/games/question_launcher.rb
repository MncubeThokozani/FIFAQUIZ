module Games
  class QuestionLauncher
    def initialize(game)
      @game = game
    end

    def start_current_question!
      question = current_question
      raise ActiveRecord::RecordNotFound, "Question not found" unless question

      ends_at = question.time_limit.seconds.from_now
      new_status = @game.sudden_death? ? :sudden_death : :in_round
      @game.update!(question_end_at: ends_at, status: new_status, countdown_ends_at: nil)

      broadcast(:question_started, {
        round_number: (@game.sudden_death? ? 5 : @game.round_number),
        index: @game.current_question_index,
        text: question.text,
        options: question.options,
        ends_at: ends_at.iso8601(3)
      })
    end

    private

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

    def broadcast(type, payload)
      return unless ActionCable.server.present?

      ActionCable.server.broadcast("game_#{@game.code}", { type: type, payload: payload })
    rescue StandardError => e
      Rails.logger.error("Broadcast failed for game=#{@game.id} type=#{type}: #{e.message}")
    end
  end
end
