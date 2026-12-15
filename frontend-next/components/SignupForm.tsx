"use client";

import { useEffect, useState } from "react";
import { useMetaTracking } from "./MetaTrackingProvider";

type FormStatus = "idle" | "loading" | "success" | "duplicate" | "error";

export default function SignupForm() {
  const { createEventId, getBrowserContext, track } = useMetaTracking();
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<FormStatus>("idle");
  const [message, setMessage] = useState("");
  const [showModal, setShowModal] = useState(false);

  useEffect(() => {
    if (status !== "success") return;

    setShowModal(true);

    const tickDurationMs = 1200;
    const hideDelayMs = 3000;
    const timeout = window.setTimeout(() => {
      setShowModal(false);
    }, tickDurationMs + hideDelayMs);

    return () => window.clearTimeout(timeout);
  }, [status]);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (status === "loading") return;

    setStatus("loading");
    setMessage("");
    setShowModal(false);

    try {
      const eventId = createEventId("newsletter_lead");
      const response = await fetch("/api/signup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ email, meta: getBrowserContext(eventId) })
      });

      const text = await response.text();
      const data = text
        ? (JSON.parse(text) as { ok?: boolean; created?: boolean; error?: string })
        : null;

      if (!response.ok) {
        throw new Error(data?.error || "Unable to sign up right now.");
      }

      if (data?.created === false) {
        setStatus("duplicate");
        setMessage("This email is already signed up.");
        return;
      }

      setStatus("success");
      track("Lead", { content_name: "UPFORIT newsletter" }, eventId);
      setMessage("");
      setEmail("");
    } catch (error) {
      const messageText =
        error instanceof Error ? error.message : "Unable to sign up right now.";
      setStatus("error");
      setMessage(messageText);
    }
  };

  return (
    <>
      <form className="signup-form" onSubmit={handleSubmit}>
        <input
          className="signup-input"
          type="email"
          name="email"
          aria-label="Email address"
          placeholder="Enter your email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            setStatus("idle");
            setMessage("");
          }}
          disabled={status === "loading"}
        />
        <button className="btn btn--solid" type="submit" disabled={status === "loading"}>
          {status === "loading" ? "SENDING..." : "GET EVENT EMAILS"}
        </button>
        {message ? (
          <p
            className={`signup-message signup-message--${status}`}
            role="status"
            aria-live="polite"
          >
            {message}
          </p>
        ) : null}
      </form>
      {showModal ? (
        <div className="signup-modal-overlay" role="presentation">
          <div className="signup-modal" role="dialog" aria-modal="true" aria-labelledby="signup-success-title">
            <div className="signup-modal__icon" aria-hidden="true">
              <svg className="signup-tick" viewBox="0 0 52 52">
                <circle className="signup-tick__circle" cx="26" cy="26" r="24" fill="none" />
                <path
                  className="signup-tick__check"
                  fill="none"
                  d="M14 27.5 L22 35 L38 18"
                />
              </svg>
            </div>
            <h3 className="signup-modal__title" id="signup-success-title">
              You're in.
            </h3>
            <p className="signup-modal__text">Thanks for signing up.</p>
          </div>
        </div>
      ) : null}
    </>
  );
}
