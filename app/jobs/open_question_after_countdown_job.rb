class OpenQuestionAfterCountdownJob < ApplicationJob
  queue_as :default

  def perform(game_id, mode = "normal")
    game = Game.find_by(id: game_id)
    return unless game

    Games::CountdownCompletion.new(game, mode: mode).call
  end
end
