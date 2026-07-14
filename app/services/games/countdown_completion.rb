module Games
  class CountdownCompletion
    def initialize(game, mode: "normal")
      @game = game
      @mode = mode.to_s
    end

    def call
      @game.with_lock do
        return unless countdown_ready?

        @game.update!(countdown_ends_at: nil)

        if sudden_death_mode?
          open_sudden_death_question!
        else
          @game.update!(status: :in_round) unless @game.in_round?
          open_normal_question!
        end
      end
    end

    private

    def countdown_ready?
      return false unless @game.countdown_ends_at.present?
      return false if Time.current < @game.countdown_ends_at

      true
    end

    def sudden_death_mode?
      @mode == "sudden_death" || @game.sudden_death?
    end

    def open_normal_question!
      launcher = QuestionLauncher.new(@game)
      launcher.start_current_question!
    end

    def open_sudden_death_question!
      attempts = @game.sudden_death_attempts || 0
      @game.update!(current_question_index: attempts) if @game.current_question_index != attempts
      @game.increment!(:sudden_death_attempts)
      @game.update!(status: :sudden_death)

      launcher = QuestionLauncher.new(@game)
      launcher.start_current_question!
    end
  end
end
