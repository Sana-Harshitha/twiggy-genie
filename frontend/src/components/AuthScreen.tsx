// Renders the sign-up and sign-in forms.
import { useState } from "react";
import type { FormEvent } from "react";

type AuthMode = "login" | "signup";

interface Props {
  busy: boolean;
  error: string | null;
  onAuthenticate: (mode: AuthMode, email: string, password: string) => Promise<void>;
}

export function AuthScreen({ busy, error, onAuthenticate }: Props) {
  const [mode, setMode] = useState<AuthMode>("signup");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    if (mode === "signup" && password !== confirmPassword) {
      setFormError("Your passwords don't match yet.");
      return;
    }
    void onAuthenticate(mode, email.trim(), password);
  }

  function changeMode(nextMode: AuthMode) {
    setMode(nextMode);
    setFormError(null);
  }

  return (
    <main className="auth-page">
      <header className="auth-topbar">
        <a className="brand-lockup" href="/" aria-label="Twiggy Genie home">
          <span className="brand-mark">t</span>
          <span>Twiggy <b>Genie</b></span>
        </a>
        <span className="auth-top-note">GOOD FOOD, RIGHT ON TIME</span>
      </header>

      <section className="auth-layout">
        <div className="auth-story">
          <span className="eyebrow"><span className="eyebrow-dot" /> YOUR EVERYDAY FOOD GENIE</span>
          <h1>Cravings called.<br /><em>We’re on our way.</em></h1>
          <p>Discover feel-good meals, made personal and delivered to your door.</p>

          <div className="auth-photo-wrap">
            <img
              className="auth-food-photo"
              src="https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=1200&q=85"
              alt="A table filled with freshly prepared food"
            />
            <div className="photo-caption">
              <span className="photo-caption-icon">✦</span>
              <div><strong>A little joy, delivered.</strong><small>Good things are cooking nearby</small></div>
            </div>
            <div className="delivery-float">
              <span className="delivery-float-icon">⌁</span>
              <span><strong>At your door</strong><small>Fresh. Fast. Just for you.</small></span>
              <span className="delivery-check">✓</span>
            </div>
          </div>

          <div className="auth-perks">
            <span><i>✓</i> Made for your tastes</span>
            <span><i>✓</i> Thoughtful food choices</span>
          </div>
        </div>

        <section className="auth-card" aria-labelledby="auth-heading">
          <div className="auth-card-heading">
            <span className="auth-card-kicker">{mode === "signup" ? "A seat at the table awaits" : "Welcome back, food lover"}</span>
            <h2 id="auth-heading">{mode === "signup" ? "Let’s get you started" : "Good to see you again"}</h2>
            <p>{mode === "signup" ? "Create your account and make every meal yours." : "Sign in to pick up where your cravings left off."}</p>
          </div>

          <div className="auth-tabs" role="tablist" aria-label="Account access">
            <button type="button" role="tab" aria-selected={mode === "signup"} className={mode === "signup" ? "active" : ""} onClick={() => changeMode("signup")}>Create account</button>
            <button type="button" role="tab" aria-selected={mode === "login"} className={mode === "login" ? "active" : ""} onClick={() => changeMode("login")}>Sign in</button>
          </div>

          <form className="auth-form" onSubmit={handleSubmit}>
            <label className="field">
              <span>Email address</span>
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                required
              />
            </label>
            <label className="field">
              <span>Password</span>
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="At least 8 characters"
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                minLength={8}
                maxLength={128}
                required
              />
            </label>
            {mode === "signup" && (
              <label className="field">
                <span>Confirm password</span>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  placeholder="Type it one more time"
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  required
                />
              </label>
            )}

            {(formError || error) && (
              <p className="auth-error" role="alert">{formError || error}</p>
            )}

            <button className="btn primary auth-submit" type="submit" disabled={busy}>
              {busy ? "One moment..." : mode === "signup" ? "Create my account" : "Sign in"}
              {!busy && <span aria-hidden="true">→</span>}
            </button>
          </form>

          <div className="auth-footnote">
            <span className="auth-shield">✓</span>
            <span>Your account and food preferences stay yours.</span>
          </div>
        </section>
      </section>
      <footer className="auth-footer">A little more delicious, every day. <span>✦</span></footer>
    </main>
  );
}
