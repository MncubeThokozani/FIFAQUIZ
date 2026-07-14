import { Suspense, lazy, useEffect } from "react";
import "./index.css";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import WinnerPage from "./Pages/WinnerPage/WinnerPage";

const WelcomePageWrapper = lazy(
  () => import("./Pages/WelcomePage/WelcomePageWrapper")
);
const PlayerRegistration = lazy(() =>
  import("./Pages/registration/PlayerRegistration").then((module) => ({
    default: module.PlayerRegistration,
  }))
);
const FifaGameHost = lazy(
  () => import("./Pages/FifaGameHostPage/FifaGameHost")
);
const LobbyScreen = lazy(() => import("./Pages/AdminLobbyPage/LobbyPage"));
const PlayerLobbyPage = lazy(
  () => import("./Pages/PlayerLobbyPage/PlayerLobbyPage")
);
const QuizPage = lazy(() => import("./Pages/QuizPage/QuizPage"));
const HostQuizView = lazy(
  () => import("./Pages/HostQuizPage/HostQuizView")
);
const HostLeaderboardPage = lazy(
  () => import("./Pages/HostLeaderboardPage/HostLeaderboardPage")
);
const HostRoundAnswersPage = lazy(
  () => import("./Pages/HostRoundAnswersPage/HostRoundAnswersPage")
);
const PlayerRoundAnswersPage = lazy(
  () => import("./Pages/PlayerRoundAnswersPage/PlayerRoundAnswersPage")
);
const PlayerRoundResultPage = lazy(
  () => import("./Pages/PlayerRoundResultPage/PlayerRoundResultPage")
);
const WaitingSuddenDeathPage = lazy(
  () => import("./Pages/WaitingSuddenDeathPage/WaitingSuddenDeathPage")
);
const EliminatedPage = lazy(
  () => import("./Pages/EliminatedPage/EliminatedPage")
);
const GameCountDownPage = lazy(
  () => import("./Pages/CountDownPage/GameCountDownPage")
);

function LoadingFallback() {
  return (
    <div className="app-loading-screen">
      <div className="app-loading-mark" />
      <div className="app-loading-text">Loading FIFA Quiz...</div>
    </div>
  );
}

function App() {
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void import("./Pages/registration/PlayerRegistration");
      void import("./Pages/FifaGameHostPage/FifaGameHost");
    }, 800);

    return () => window.clearTimeout(timer);
  }, []);

  return (
    <BrowserRouter>
      <Suspense fallback={<LoadingFallback />}>
        <Routes>
          <Route path="/" element={<WelcomePageWrapper />} />
          <Route path="/admin" element={<FifaGameHost />} />
          <Route path="/player" element={<PlayerRegistration />} />
          <Route path="/lobby/:code" element={<LobbyScreen />} />
          <Route path="/player/lobby/:code" element={<PlayerLobbyPage />} />
          <Route path="/game/:code/question" element={<QuizPage />} />
          <Route path="/game/:code/host" element={<HostQuizView />} />
          <Route
            path="/game/:code/countdown"
            element={<GameCountDownPage role="player" />}
          />
          <Route
            path="/game/:code/host-countdown"
            element={<GameCountDownPage role="host" />}
          />
          <Route
            path="/game/:code/leaderboard"
            element={<HostLeaderboardPage />}
          />
          <Route
            path="/game/:code/round-answers"
            element={<HostRoundAnswersPage />}
          />
          <Route
            path="/game/:code/player-round-answers"
            element={<PlayerRoundAnswersPage />}
          />
          <Route
            path="/game/:code/round-result"
            element={<PlayerRoundResultPage />}
          />
          <Route
            path="/game/:code/sudden-death-wait"
            element={<WaitingSuddenDeathPage />}
          />
          <Route path="/game/:code/eliminated" element={<EliminatedPage />} />
          <Route path="/game/:code/winner" element={<WinnerPage />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}

export default App;
