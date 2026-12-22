# ⚽ FIFA Quiz
<img width="1727" height="997" alt="Screenshot 2026-11-30 at 13 43 49" src="https://github.com/user-attachments/assets/6d1c8c25-d101-4dde-9c75-f1e85d66c67f" />


A real-time multiplayer football quiz built with React, TypeScript, and Ruby on Rails. Hosts create a quiz session, players join using a game code, and participants compete through timed rounds, eliminations, and sudden-death tiebreakers. Want to play? Here's the link: https://fifaquiz.vercel.app

## Features

- Separate host and player screens.
- Six-digit game codes.
- Support for up to eight players, plus the host.
- Player lobby with ready status.
- Four regular rounds with five questions per round.
- Timed multiple-choice questions and synchronized countdowns.
- Round answer reviews, results, and leaderboards.
- Player elimination and sudden-death tiebreakers.
- Winner screen with animations and celebration effects.
- Live game updates through Rails Action Cable.

## Tech Stack

| Layer | Technologies |
| --- | --- |
| Frontend | React 19, TypeScript, Vite 7 |
| Navigation | React Router |
| Styling | CSS, CSS Modules, Bootstrap |
| Animations | Lottie, React Confetti |
| Backend | Ruby on Rails 8 |
| Database | PostgreSQL |
| Real-time updates | Action Cable |
| Deployment configuration | Vercel frontend, Render backend |

## Requirements

- Node.js 20.19+ or 22.12+
- npm
- Ruby 3.3.9
- Bundler
- PostgreSQL installed and running

## Deployment configuration

The frontend is deployed on Vercel and the Rails API and PostgreSQL database are deployed on Render. Keep deployment secrets in the provider environment settings; do not commit them to this repository.

### Render API

The `render.yaml` blueprint creates the API service and database. Configure these service environment variables in Render:

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | Automatically linked from the Render database by the blueprint |
| `RAILS_MASTER_KEY` | The contents of the Rails `config/master.key` for this app |
| `FRONTEND_ORIGINS` | The Vercel production URL, such as `https://your-app.vercel.app`; comma-separate any additional allowed origins |

The service runs database migrations and seeds questions at startup. Set `RESEED_QUESTIONS=1` only when intentionally resetting existing game data and reseeding questions.

### Vercel frontend

Set these project environment variables in Vercel, then redeploy so Vite rebuilds the frontend with the new API address:

| Variable | Value |
| --- | --- |
| `VITE_API_BASE_URL` | The new Render API URL, such as `https://your-api.onrender.com` |
| `VITE_ACTION_CABLE_URL` | Optional; defaults to the API URL with `/cable` and `wss://` |

Set them for each Vercel environment that should connect to the API (Production, Preview, or Development). Vite variables are public client configuration, so never put passwords or secret tokens in them. After changing the Vercel domain, update Render's `FRONTEND_ORIGINS` to match it.

## Local Setup

Run the following commands from the project directory.

### 1. Install dependencies

```bash
npm ci
bundle install
```

### 2. Configure the frontend

Create a `.env.local` file in the project root:

```env
VITE_API_BASE_URL=http://localhost:3000
VITE_ACTION_CABLE_URL=ws://localhost:3000/cable
```

Restart the frontend development server after changing these values.

### 3. Prepare the database

The default local databases are `bok_quiz_development` and `bok_quiz_test`. Adjust `config/database.yml` if your PostgreSQL setup requires a username, password, or different connection settings.

```bash
bin/rails db:create db:migrate db:seed
```

Quiz questions are loaded from `db
