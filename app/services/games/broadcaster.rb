module Games
  class Broadcaster
    def initialize(game)
      @game = game
    end

    def publish(type, payload = {})
      return unless ActionCable.server.present?

      channel_name = "game:#{@game.id}"
      safe_payload = normalize_payload(payload || {})
      message = { type: type.to_s, payload: safe_payload }

      Rails.logger.debug("Broadcasting to #{channel_name}: #{message.inspect}")
      ActionCable.server.broadcast(channel_name, message)
    rescue StandardError => e
      Rails.logger.error("Broadcast failed for game=#{@game.id} type=#{type}: #{e.message}")
    end

    def state_changed!
      publish(:game_state_changed, {
        status: @game.status,
        round_number: @game.round_number,
        current_question_index: @game.current_question_index,
        countdown_ends_at: @game.countdown_ends_at&.iso8601(3)
      })
    end

    private

    def normalize_payload(obj)
      case obj
      when Array
        obj.map { |entry| normalize_payload(entry) }
      when Hash
        normalized = {}
        obj.each do |key, value|
          normalized[key] = normalize_payload(value)
        end

        if normalized.key?("name") && normalized["name"].is_a?(Hash)
          inner = normalized["name"]["name"] || normalized["name"][:@name] || normalized["name"].to_s
          normalized["name"] = inner.to_s
        end

        if normalized.key?(:name) && normalized[:name].is_a?(Hash)
          inner = normalized[:name][:name] || normalized[:name][:@name] || normalized[:name].to_s
          normalized[:name] = inner.to_s
        end

        normalized
      else
        obj
      end
    end
  end
end
