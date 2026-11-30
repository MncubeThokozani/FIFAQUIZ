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
