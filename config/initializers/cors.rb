frontend_origins = ENV.fetch("FRONTEND_ORIGINS", "")
  .split(",")
  .map(&:strip)
  .reject(&:blank?)

Rails.application.config.middleware.insert_before 0, Rack::Cors do
  allow do
    origins 'http://localhost:5173',
            'http://localhost:5174',
            'http://localhost:5175',
            'http://localhost:5176',
            'https://fifa-quiz.vercel.app',
            %r{\Ahttps://[a-z0-9-]+\.vercel\.app\z},
            %r{\Ahttp://127\.0\.0\.1:\d+},
            %r{\Ahttp://192\.168\.\d+\.\d+(?::\d+)?},
            %r{\Ahttp://10\.\d+\.\d+\.\d+(?::\d+)?},
            %r{\Ahttp://.*\.local(?::\d+)?},
            *frontend_origins
    resource "/api/*", headers: :any, methods: [ :get, :post, :options ]
    resource "/cable", headers: :any, methods: [ :get, :post, :options ]
  end
end

# Be sure to restart your server when you modify this file.

# Avoid CORS issues when API is called from the frontend app.
# Handle Cross-Origin Resource Sharing (CORS) in order to accept cross-origin Ajax requests.

# Read more: https://github.com/cyu/rack-cors

# Rails.application.config.middleware.insert_before 0, Rack::Cors do
#   allow do
#     origins "example.com"
#
#     resource "*",
#       headers: :any,
#       methods: [:get, :post, :put, :patch, :delete, :options, :head]
#   end
# end


### Remove duplicate default block
