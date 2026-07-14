import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import Confetti from "react-confetti";
import backgroundImg from "./BackgroundImage.optimized.jpg";
import backgroundVideoUrl from "./BackgroundVideo.mov";
import winnerSongUrl from "./winner-song.mp3";
import "./WinnerScreen.css";

export interface WinnerScreenProps {
  title?: string;
  name?: string;
  message?: string;
  textColor?: string;
  primaryColor?: string;
  secondaryColor?: string;
  background?: string;
  backgroundVideo?: string;
  celebrationAudio?: string;
  audioVolume?: number;
  overlayOpacity?: number;
  confettiPieces?: number;
}

const WinnerScreen: React.FC<WinnerScreenProps> = ({
  title = "WINNER",
  name,
  message,
  textColor = "#EAEAEA",
  primaryColor = "#007A33",
  secondaryColor = "#F4C300",
  background,
  backgroundVideo,
  celebrationAudio,
  audioVolume = 0.85,
  overlayOpacity = 0.3,
  confettiPieces = 200,
}) => {
  const navigate = useNavigate();
  const [windowSize, setWindowSize] = useState({ width: 0, height: 0 });
  const [isScreenReady, setIsScreenReady] = useState(false);
  const celebrationAudioRef = useRef<HTMLAudioElement | null>(null);

  const handleReturnHome = () => {
    celebrationAudioRef.current?.pause();
    navigate("/");
  };

  useEffect(() => {
    const handleResize = () =>
      setWindowSize({ width: window.innerWidth, height: window.innerHeight });
    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      requestAnimationFrame(() => setIsScreenReady(true));
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (!isScreenReady) return;

    const audioSrc =
      celebrationAudio && celebrationAudio.trim().length > 0
        ? celebrationAudio.trim()
        : winnerSongUrl;
    const audio = new Audio(audioSrc);
    audio.loop = true;
    audio.volume = Math.min(Math.max(audioVolume, 0), 1);
    celebrationAudioRef.current = audio;

    void audio.play().catch(() => {
      // Browsers may block autoplay until the user has interacted.
    });

    return () => {
      audio.pause();
      audio.currentTime = 0;
      celebrationAudioRef.current = null;
    };
  }, [celebrationAudio, audioVolume, isScreenReady]);

  const backgroundImageUrl =
    background && background.trim().length > 0
      ? background.trim()
      : backgroundImg;
  const videoUrl =
    backgroundVideo && backgroundVideo.trim().length > 0
      ? backgroundVideo.trim()
      : backgroundVideoUrl;

  const styleVars = {
    "--primary": primaryColor,
    "--secondary": secondaryColor,
    "--overlay-opacity": Math.min(Math.max(overlayOpacity, 0), 1).toString(),
    "--bg-image": `url(${backgroundImageUrl})`,
  } as React.CSSProperties;

  return (
    <div className="winner-container" style={styleVars}>
      <video
        className="winner-background-video"
        src={videoUrl}
        poster={backgroundImageUrl}
        autoPlay
        muted
        loop
        playsInline
        preload="metadata"
      />
      <div className="overlay" />

      <Confetti
        width={windowSize.width}
        height={windowSize.height}
        colors={[primaryColor, secondaryColor]}
        recycle
        run={isScreenReady}
        numberOfPieces={isScreenReady ? confettiPieces : 0}
        style={{ zIndex: 3, pointerEvents: "none" }}
      />

      <div className="title-block">
        <div className="title" style={{ color: textColor }}>
          {title}
        </div>
        {message ? <div className="message">{message}</div> : null}

        <div>
          {name ? <div className="name">{name}</div> : null}
        </div>
      </div>

      <div className="home-button-container">
        <button className="home-button" onClick={handleReturnHome}>
          🏠 Return to Home
        </button>
      </div>
    </div>
  );
};

export default WinnerScreen;
