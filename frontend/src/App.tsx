// Coordinates account state, chat interactions, and order confirmations.
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { deleteAccount, fetchAccount, loginAccount, signupAccount, streamChat, streamMockChat } from "./api";
import { AuthScreen } from "./components/AuthScreen";
import { ConfirmationCard } from "./components/ConfirmationCard";
import { MessageBubble } from "./components/MessageBubble";
import { ProfileBar } from "./components/ProfileBar";
import { StatusBanner } from "./components/StatusBanner";
import type { ChatMessage, OrderPreview, SseEvent, UserProfile } from "./types";

const INITIAL_PROFILE: UserProfile = {
  diet: "veg",
  allergens: ["peanut"],
  city: "Bengaluru",
  budget: 500,
  delivery_address: "Indiranagar, Bengaluru",
};

const QUICK_PROMPTS = [
  "Show 2 open veg options under INR 300 in Bengaluru",
  "Suggest a light Jain lunch in Mumbai",
  "Preview a high-value party order above INR 2,000",
];

const FOOD_CARDS = [
  {
    title: "Fresh & feel-good",
    detail: "Colorful bowls, bright flavors",
    prompt: "Suggest a fresh, healthy lunch under INR 400",
    image: "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=700&q=80",
  },
  {
    title: "Comfort classics",
    detail: "A cozy favorite is calling",
    prompt: "Find me a comforting dinner under INR 500",
    image: "https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=700&q=80",
  },
  {
    title: "A little celebration",
    detail: "Make tonight feel special",
    prompt: "Preview a party order for four people",
    image: "https://images.unsplash.com/photo-1547595628-c61a29f496f0?auto=format&fit=crop&w=700&q=80",
  },
];

function uid() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export default function App() {
  const [profile, setProfile] = useState<UserProfile>(INITIAL_PROFILE);
  const [allergenInput, setAllergenInput] = useState("peanut");
  const [token, setToken] = useState<string | null>(() => window.localStorage.getItem("twiggy_token"));
  const [accountEmail, setAccountEmail] = useState("");
  const [authChecking, setAuthChecking] = useState(() => Boolean(window.localStorage.getItem("twiggy_token")));
  const [authBusy, setAuthBusy] = useState(false);
  const [mockMode, setMockMode] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [lastOrderId, setLastOrderId] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const savedToken = window.localStorage.getItem("twiggy_token");
    if (!savedToken) {
      return;
    }

    let active = true;
    void fetchAccount(savedToken)
      .then((account) => {
        if (!active) return;
        setAccountEmail(account.email);
        setProfile({
          diet: account.diet,
          allergens: account.allergens,
          city: account.city,
          budget: account.budget,
          delivery_address: account.delivery_address,
        });
        setAllergenInput(account.allergens.join(", "));
      })
      .catch((err: unknown) => {
        if (!active) return;
        window.localStorage.removeItem("twiggy_token");
        setToken(null);
        setError(
          err instanceof Error
            ? `Couldn't restore your account session: ${err.message}`
            : "Couldn't restore your account session. Please sign in again.",
        );
      })
      .finally(() => {
        if (active) setAuthChecking(false);
      });

    return () => {
      active = false;
    };
  }, []);

  function buildNormalizedProfile(): UserProfile {
    return {
      ...profile,
      allergens: allergenInput
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean),
    };
  }

  function handleProfileChange(next: UserProfile) {
    setProfile(next);
  }

  function handleAllergenInputChange(val: string) {
    setAllergenInput(val);
  }

  function applyAccountSession(session: {
    token: string;
    email: string;
    diet: UserProfile["diet"];
    allergens: string[];
    city: string;
    budget: number;
    delivery_address: string;
  }) {
    const nextProfile: UserProfile = {
      diet: session.diet,
      allergens: session.allergens,
      city: session.city,
      budget: session.budget,
      delivery_address: session.delivery_address,
    };
    window.localStorage.setItem("twiggy_token", session.token);
    setToken(session.token);
    setAccountEmail(session.email);
    setProfile(nextProfile);
    setAllergenInput(session.allergens.join(", "));
    setError(null);
    setAuthChecking(false);
  }

  async function handleAuthenticate(mode: "login" | "signup", email: string, password: string) {
    setAuthBusy(true);
    setError(null);
    try {
      const session =
        mode === "signup"
          ? await signupAccount({ email, password, ...buildNormalizedProfile() })
          : await loginAccount({ email, password });
      applyAccountSession(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not authenticate your account.");
    } finally {
      setAuthBusy(false);
    }
  }

  function clearAccountSession() {
    abortRef.current?.abort();
    window.localStorage.removeItem("twiggy_token");
    setToken(null);
    setAccountEmail("");
    setProfile(INITIAL_PROFILE);
    setAllergenInput("peanut");
    setMessages([]);
    setPreview(null);
    setLastOrderId(null);
    setError(null);
  }

  async function handleDeleteAccount() {
    if (!token || !window.confirm("Delete your account and its order history? This cannot be undone.")) return;
    setAuthBusy(true);
    try {
      await deleteAccount(token);
      clearAccountSession();
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete the account.");
    } finally {
      setAuthBusy(false);
    }
  }

  function resetChat() {
    abortRef.current?.abort();
    setMessages([]);
    setPreview(null);
    setError(null);
  }

  async function sendPrompt(text: string) {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    setError(null);
    setLoading(true);

    const userMsg: ChatMessage = { id: uid(), role: "user", content: trimmed, tools: [] };
    const assistantId = uid();
    const historyForApi = [...messages, userMsg].map(({ role, content }) => ({ role, content }));

    setMessages((prev) => [
      ...prev,
      userMsg,
      { id: assistantId, role: "assistant", content: "", tools: [] },
    ]);
    setInput("");

    const controller = new AbortController();
    abortRef.current = controller;

    let replyText = "";
    const toolsUsed: string[] = [];

    const handleEvent = (evt: SseEvent) => {
      if (evt.type === "error") {
        setError(evt.detail ?? "Backend returned an error event.");
        return;
      }

      const toolName = evt.tool ?? evt.tool_name;
      if (toolName && !toolsUsed.includes(toolName)) {
        toolsUsed.push(toolName);
      }

      if (typeof evt.delta === "string") {
        replyText += evt.delta;
      } else if (typeof evt.reply === "string") {
        replyText = evt.reply;
      }

      if (evt.order_id) {
        setLastOrderId(evt.order_id);
      }

      if (evt.requires_confirmation && evt.confirmation_id) {
        const subtotal = typeof evt.subtotal === "number" ? evt.subtotal : undefined;
        setPreview({
          confirmationId: evt.confirmation_id,
          restaurant: evt.restaurant,
          subtotal,
          etaMinutes: evt.eta_minutes,
          highValueWarning: typeof subtotal === "number" ? subtotal > 2000 : false,
        });
      }

      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId ? { ...m, content: replyText, tools: [...toolsUsed] } : m,
        ),
      );
    };

    try {
      if (mockMode) {
        await streamMockChat(buildNormalizedProfile(), [...messages, userMsg], handleEvent, controller.signal);
      } else {
        if (!token) throw new Error("Please sign in to start a delivery chat.");
        await streamChat(token, historyForApi, buildNormalizedProfile(), handleEvent, controller.signal);
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        if (err instanceof Error && err.message.startsWith("401 Unauthorized")) {
          clearAccountSession();
          setError("Your session expired. Please sign in again.");
        } else {
          setError(err instanceof Error ? err.message : "Failed to stream response.");
        }
      }
    } finally {
      setLoading(false);
      abortRef.current = null;
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void sendPrompt(input);
  }

  if (authChecking) {
    return <div className="app-loading"><span className="brand-mark">t</span><p>Setting your table...</p></div>;
  }

  if (!token) {
    return <AuthScreen busy={authBusy} error={error} onAuthenticate={handleAuthenticate} />;
  }

  return (
    <div className="app-frame">
      <header className="app-topbar">
        <a className="brand-lockup" href="/" aria-label="Twiggy Genie home">
          <span className="brand-mark">t</span>
          <span>Twiggy <b>Genie</b></span>
        </a>
        <div className="topbar-location"><span>⌖</span><div><small>Delivering to</small><strong>{profile.city}</strong></div></div>
        <div className="topbar-account"><span className="account-avatar">{accountEmail.slice(0, 1).toUpperCase() || "G"}</span><span>{accountEmail}</span></div>
      </header>
      <div className="app-shell">
      <ProfileBar
        profile={profile}
        allergenInput={allergenInput}
        hasToken={Boolean(token)}
        accountEmail={accountEmail}
        accountBusy={authBusy}
        mockMode={mockMode}
        onProfileChange={handleProfileChange}
        onAllergenInputChange={handleAllergenInputChange}
        onToggleMock={setMockMode}
        onResetChat={resetChat}
        onSignOut={clearAccountSession}
        onDeleteAccount={() => void handleDeleteAccount()}
      />

      <main className="panel">
        <div className="panel-header">
          <div>
            <span className="panel-kicker">YOUR PERSONAL FOOD ASSISTANT</span>
            <strong className="panel-title">What sounds good today?</strong>
          </div>
          {loading && (
            <button type="button" className="btn" onClick={() => abortRef.current?.abort()}>
              Stop
            </button>
          )}
        </div>

        {error && <StatusBanner kind="error" message={error} onDismiss={() => setError(null)} />}

        <div className="chat-stream">
          {messages.length === 0 ? (
            <div className="welcome-content">
              <section className="delivery-hero">
                <img
                  src="https://images.unsplash.com/photo-1547595628-c61a29f496f0?auto=format&fit=crop&w=1100&q=85"
                  alt="A spread of delicious meals ready to share"
                />
                <div className="delivery-hero-copy">
                  <span className="hero-pill">A GOOD DAY STARTS HERE</span>
                  <h2>Something delicious<br />is just around the corner.</h2>
                  <p>Tell us what you’re craving. We’ll find your kind of good.</p>
                </div>
                <span className="hero-sparkle">✦</span>
              </section>
              <div className="welcome-section-title">
                <div><span className="panel-kicker">A LITTLE INSPIRATION</span><h3>Pick your mood</h3></div>
                <span>Made for you ✦</span>
              </div>
              <div className="food-card-grid">
                {FOOD_CARDS.map((card) => (
                  <button
                    key={card.title}
                    type="button"
                    className="food-card"
                    onClick={() => void sendPrompt(card.prompt)}
                  >
                    <img src={card.image} alt="" loading="lazy" />
                    <span className="food-card-copy"><strong>{card.title}</strong><small>{card.detail}</small></span>
                    <span className="food-card-arrow" aria-hidden="true">↗</span>
                  </button>
                ))}
              </div>
              <div className="prompt-suggestions">
                <span>Or try asking</span>
                {QUICK_PROMPTS.map((prompt) => (
                  <button key={prompt} type="button" className="suggestion-chip" onClick={() => void sendPrompt(prompt)}>
                    {prompt}<span aria-hidden="true">→</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m, idx) => (
              <MessageBubble
                key={m.id}
                message={m}
                isStreaming={loading && idx === messages.length - 1 && m.role === "assistant"}
              />
            ))
          )}
        </div>

        <form className="composer" onSubmit={handleSubmit}>
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void sendPrompt(input);
              }
            }}
            placeholder="Ask for dishes, check allergens, or preview an order..."
          />
          <button type="submit" className="btn primary" disabled={loading || !input.trim()}>
            {loading ? "Streaming..." : "Send"}
          </button>
        </form>
      </main>

      <ConfirmationCard
        preview={preview}
        lastOrderId={lastOrderId}
        disabled={loading}
        onConfirm={() => {
          if (!preview) return;
          const id = preview.confirmationId;
          setPreview(null);
          void sendPrompt(`Yes, confirm and place order ${id}.`);
        }}
        onDismiss={() => setPreview(null)}
      />
      </div>
    </div>
  );
}