import { useCallback, useEffect, useRef, useState } from "react";
import {
  getCountdownSeconds,
  isCountdownPayload,
  type CountdownStartedPayload,
} from "../lib/gameFlow";

type UseRoundCountdownOptions<TQuestion> = {
  initialCountdown?: CountdownStartedPayload | null;
  onRevealQuestion: (question: TQuestion) => void;
};

export function useRoundCountdown<TQuestion>({
  initialCountdown = null,
  onRevealQuestion,
}: UseRoundCountdownOptions<TQuestion>) {
  const [countdown, setCountdown] = useState<CountdownStartedPayload | null>(
    initialCountdown
  );
  // The app has dedicated countdown routes. When a quiz screen is mounted
  // without countdown data, the countdown has already completed and the
  // question should be shown immediately.
  const [showQuiz, setShowQuiz] = useState(initialCountdown === null);
  const pendingQuestionRef = useRef<TQuestion | null>(null);
  const countdownKeyRef = useRef<string>("");

  const getCountdownKey = useCallback((payload: CountdownStartedPayload) => {
    return `${payload.round_number}:${payload.is_sudden_death ? "sd" : "normal"}:${payload.ends_at ?? ""}`;
  }, []);

  const beginCountdown = useCallback(
    (payload: CountdownStartedPayload) => {
      const key = getCountdownKey(payload);
      if (countdownKeyRef.current === key) {
        return;
      }

      countdownKeyRef.current = key;
      pendingQuestionRef.current = null;
      setCountdown(payload);
      setShowQuiz(false);
    },
    [getCountdownKey]
  );

  const queueQuestion = useCallback((question: TQuestion) => {
    if (showQuiz) {
      onRevealQuestion(question);
      return;
    }

    pendingQuestionRef.current = question;

    if (countdownKeyRef.current === "" && !countdown) {
      setShowQuiz(true);
      onRevealQuestion(question);
      pendingQuestionRef.current = null;
    }
  }, [countdown, onRevealQuestion, showQuiz]);

  const completeCountdown = useCallback(() => {
    setCountdown(null);
    setShowQuiz(true);
    if (pendingQuestionRef.current) {
      onRevealQuestion(pendingQuestionRef.current);
      pendingQuestionRef.current = null;
    }
  }, [onRevealQuestion]);

  const handleCountdownMessage = useCallback(
    (payload: unknown) => {
      if (!isCountdownPayload(payload)) return;
      beginCountdown(payload);
    },
    [beginCountdown]
  );

  const handleQuestionMessage = useCallback(
    (question: TQuestion) => {
      queueQuestion(question);
    },
    [queueQuestion]
  );

  useEffect(() => {
    if (initialCountdown) {
      beginCountdown(initialCountdown);
    }
  }, [beginCountdown, initialCountdown]);

  return {
    countdown,
    showQuiz,
    beginCountdown,
    queueQuestion,
    completeCountdown,
    handleCountdownMessage,
    handleQuestionMessage,
    countdownLabel: countdown?.is_sudden_death
      ? "SUDDEN DEATH"
      : `ROUND ${countdown?.round_number ?? ""}`,
    countdownSeconds: getCountdownSeconds(countdown),
  };
}
