class AddCountdownEndsAtToGames < ActiveRecord::Migration[8.0]
  def change
    add_column :games, :countdown_ends_at, :datetime
  end
end
