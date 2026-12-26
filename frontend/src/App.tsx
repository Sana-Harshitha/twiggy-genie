// Why this file exists: coordinate authentication, saved profile data, chat, cart, and order actions.
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  addCartItem,
  cancelOrder,
  deleteAccount,
  fetchAccount,
  fetchCart,
  fetchOrders,
  loginAccount,
  placeRestaurantOrder,
  previewRestaurantOrder,
  removeCartItem,
  signupAccount,
  streamChat,
  streamMockChat,
  updateAccount,
} from "./api";
import { AuthScreen } from "./components/AuthScreen";
import { BrandMark } from "./components/BrandMark";
import { CartPanel } from "./components/CartPanel";
import { MessageBubble } from "./components/MessageBubble";
import { ProfileBar } from "./components/ProfileBar";
import { StatusBanner } from "./components/StatusBanner";
import type {
  AgentToolResult,
  CartSnapshot,
  ChatMessage,
  DishRecommendation,
  OrderPreview,
  OrderRecord,
  Recommendation,
  RestaurantRecommendation,
  SseEvent,
  UserProfile,
} from "./types";

const INITIAL_PROFILE: UserProfile = {
  diet: "veg",
  allergens: ["peanut"],
  city: "Bengaluru",
  budget: 500,
  delivery_address: "Indiranagar, Bengaluru",
};

const QUICK_PROMPTS = [
  "Find a vegetarian meal under ₹300",
  "Suggest a light Jain lunch",
  "Plan dinner for four under ₹2,000",
];

const FOOD_CARDS = [
  {
    title: "Fresh & feel-good",
    detail: "Bright bowls, crisp greens",
    prompt: "Suggest a fresh, healthy lunch under INR 400",
    image: "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=700&q=80",
  },
  {
    title: "Comfort classics",
    detail: "Warm, familiar favorites",
    prompt: "Find me a comforting dinner under INR 500",
    image: "https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=700&q=80",
  },
  {
    title: "A little celebration",
    detail: "Good food to share tonight",
    prompt: "Preview a party order for four people",
    image: "https://images.unsplash.com/photo-1547595628-c61a29f496f0?auto=format&fit=crop&w=700&q=80",
  },
];

function uid() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function finiteNumber(value: unknown): number | null {
  const parsed = typeof value === "number"
    ? value
    : typeof value === "string" && value.trim()
      ? Number(value)
      : Number.NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizedString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function asksForRestaurants(message: string): boolean {
  return (
    /\brestaurants?\b/i.test(message) ||
    /\bfood places?\b/i.test(message) ||
    /\bplaces?\s+to\s+(?:eat|dine|order)\b/i.test(message) ||
    /\bwhere\s+can\s+i\s+(?:eat|dine)\b/i.test(message)
  );
}

function extractRecommendations(
  toolResults: AgentToolResult[],
  userMessage: string,
): Recommendation[] {
  const restaurants = new Map<string, RestaurantRecommendation>();
  const dishes: DishRecommendation[] = [];

  for (const toolResult of toolResults) {
    const result = asRecord(toolResult.result);
    if (!result) continue;

    if (toolResult.tool === "search_restaurants" && Array.isArray(result.restaurants)) {
      for (const value of result.restaurants) {
        const row = asRecord(value);
        if (!row || typeof row.id !== "string") continue;
        restaurants.set(row.id, {
          kind: "restaurant",
          id: row.id,
          name: String(row.name ?? row.id),
          city: String(row.city ?? ""),
          cuisine: String(row.cuisine ?? ""),
          rating: finiteNumber(row.rating) ?? 0,
          etaMinutes: finiteNumber(row.eta_minutes) ?? 0,
          isOpen: Boolean(row.is_open),
          priceBand: Number(row.price_band ?? 0),
        });
      }
    }

    if (toolResult.tool === "get_menu" && Array.isArray(result.dishes)) {
      const restaurant = asRecord(result.restaurant);
      if (!restaurant || typeof restaurant.id !== "string") continue;
      const restaurantId = restaurant.id;
      const restaurantName = normalizedString(restaurant.name) ?? restaurantId;
      const city = normalizedString(restaurant.city) ?? "";
      const restaurantEta = finiteNumber(restaurant.eta_minutes);
      for (const value of result.dishes) {
        const row = asRecord(value);
        const dishId = row && (normalizedString(row.dish_id) ?? normalizedString(row.id));
        if (!row || !dishId || row.allowed_for_profile !== true) continue;
        const dietType = normalizedString(row.diet_type) ?? normalizedString(row.veg_type);
        dishes.push({
          kind: "dish",
          id: dishId,
          dishId,
          name: normalizedString(row.name) ?? dishId,
          restaurantId: normalizedString(row.restaurant_id) ?? restaurantId,
          restaurantName: normalizedString(row.restaurant_name) ?? restaurantName,
          city: normalizedString(row.city) ?? city,
          price: finiteNumber(row.price_inr) ?? finiteNumber(row.price),
          etaMinutes: finiteNumber(row.eta_minutes) ?? restaurantEta,
          distanceKm: finiteNumber(row.distance_km) ?? finiteNumber(restaurant.distance_km),
          rating: finiteNumber(row.rating) ?? 0,
          restaurantRating: finiteNumber(row.restaurant_rating) ?? finiteNumber(restaurant.rating) ?? 0,
          dietType: dietType === "veg" || dietType === "egg" || dietType === "nonveg"
            ? dietType
            : "unknown",
          jainFriendly: row.jain_friendly === true,
          spiceLevel: finiteNumber(row.spice_level),
          prepMinutes: finiteNumber(row.prep_minutes),
          allergens: Array.isArray(row.allergens)
            ? row.allergens.filter((allergen): allergen is string => typeof allergen === "string")
            : [],
          variant: normalizedString(row.variant),
          allowed: row.allowed_for_profile === true,
          guardrailReasons: Array.isArray(row.guardrail_reasons)
            ? row.guardrail_reasons.map(String)
            : [],
        });
      }
    }
  }

  return [
    ...(asksForRestaurants(userMessage) ? restaurants.values() : []),
    ...dishes,
  ];
}

export default function App() {
  const [profile, setProfile] = useState<UserProfile>(INITIAL_PROFILE);
  const [allergenInput, setAllergenInput] = useState("peanut");
  const [token, setToken] = useState<string | null>(() => window.localStorage.getItem("twiggy_token"));
  const [accountEmail, setAccountEmail] = useState("");
  const [authChecking, setAuthChecking] = useState(() => Boolean(window.localStorage.getItem("twiggy_token")));
  const [authBusy, setAuthBusy] = useState(false);
  const [profileBusy, setProfileBusy] = useState(false);
  const [cartBusy, setCartBusy] = useState(false);
  const [mockMode, setMockMode] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cart, setCart] = useState<CartSnapshot | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [orderPreviews, setOrderPreviews] = useState<Record<string, OrderPreview>>({});
  const [rightPanel, setRightPanel] = useState<"cart" | "orders">("cart");

  const abortRef = useRef<AbortController | null>(null);

  async function refreshAccountData(currentToken: string) {
    try {
      const [nextCart, nextOrders] = await Promise.all([
        fetchCart(currentToken),
        fetchOrders(currentToken),
      ]);
      setCart(nextCart);
      setOrders(nextOrders);
    } catch (err) {
      setError(err instanceof Error ? `Couldn't load your cart and orders: ${err.message}` : "Couldn't load your cart and orders.");
    }
  }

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
        void refreshAccountData(savedToken);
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

  async function handleSaveProfile() {
    if (!token) return;
    setProfileBusy(true);
    setError(null);
    try {
      const saved = await updateAccount(token, buildNormalizedProfile());
      const nextProfile: UserProfile = {
        diet: saved.diet,
        allergens: saved.allergens,
        city: saved.city,
        budget: saved.budget,
        delivery_address: saved.delivery_address,
      };
      setProfile(nextProfile);
      setAllergenInput(saved.allergens.join(", "));
    } catch (err) {
      setError(err instanceof Error ? `Couldn't save your preferences: ${err.message}` : "Couldn't save your preferences.");
    } finally {
      setProfileBusy(false);
    }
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
      await refreshAccountData(session.token);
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
    setCart(null);
    setOrders([]);
    setOrderPreviews({});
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

  async function handleAddDish(dishId: string) {
    if (!token) return;
    setCartBusy(true);
    setError(null);
    try {
      setCart(await addCartItem(token, dishId));
      setOrderPreviews({});
    } catch (err) {
      setError(err instanceof Error ? `Couldn't add that dish: ${err.message}` : "Couldn't add that dish.");
    } finally {
      setCartBusy(false);
    }
  }

  async function handleRemoveDish(dishId: string) {
    if (!token) return;
    setCartBusy(true);
    setError(null);
    try {
      setCart(await removeCartItem(token, dishId));
      setOrderPreviews({});
    } catch (err) {
      setError(err instanceof Error ? `Couldn't remove that dish: ${err.message}` : "Couldn't remove that dish.");
    } finally {
      setCartBusy(false);
    }
  }

  async function handlePreviewOrder(restaurantId: string) {
    if (!token) return;
    setCartBusy(true);
    setError(null);
    try {
      const response = await previewRestaurantOrder(token, restaurantId);
      setOrderPreviews((previous) => ({
        ...previous,
        [restaurantId]: {
          confirmationId: response.confirmation_id,
          restaurantId: response.restaurant_id,
          restaurant: response.restaurant_name,
          deliveryAddress: response.delivery_address,
          items: response.items,
          subtotal: response.subtotal,
          etaMinutes: response.eta_minutes,
          highValueWarning: response.requires_high_value_confirm,
        },
      }));
    } catch (err) {
      setError(err instanceof Error ? `Couldn't preview this order: ${err.message}` : "Couldn't preview this order.");
    } finally {
      setCartBusy(false);
    }
  }

  async function handlePlaceOrder(orderPreview: OrderPreview, confirmHighValue: boolean) {
    if (!token) return;
    setCartBusy(true);
    setError(null);
    try {
      await placeRestaurantOrder(token, orderPreview.confirmationId, confirmHighValue);
      setOrderPreviews((previous) => {
        const next = { ...previous };
        delete next[orderPreview.restaurantId];
        return next;
      });
      await refreshAccountData(token);
    } catch (err) {
      setError(err instanceof Error ? `Couldn't place this order: ${err.message}` : "Couldn't place this order.");
    } finally {
      setCartBusy(false);
    }
  }

  async function handleCancelOrder(orderId: string) {
    if (!token) return;
    setCartBusy(true);
    setError(null);
    try {
      await cancelOrder(token, orderId);
      await refreshAccountData(token);
    } catch (err) {
      setError(err instanceof Error ? `Couldn't cancel this order: ${err.message}` : "Couldn't cancel this order.");
    } finally {
      setCartBusy(false);
    }
  }

  function resetChat() {
    abortRef.current?.abort();
    setMessages([]);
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
    let recommendations: Recommendation[] = [];

    const handleEvent = (evt: SseEvent) => {
      if (evt.type === "error") {
        setError(evt.detail ?? "Backend returned an error event.");
        return;
      }

      if (evt.tool_results) {
        recommendations = extractRecommendations(evt.tool_results, trimmed);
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

      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? { ...m, content: replyText, tools: [...toolsUsed], recommendations }
            : m,
        ),
      );
    };

    try {
      if (mockMode) {
        await streamMockChat(buildNormalizedProfile(), [...messages, userMsg], handleEvent, controller.signal);
      } else {
        if (!token) throw new Error("Please sign in to start a delivery chat.");
        await streamChat(token, historyForApi, handleEvent, controller.signal);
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
    return <div className="app-loading"><BrandMark /><p>Setting your table...</p></div>;
  }

  if (!token) {
    return (
      <AuthScreen
        busy={authBusy}
        error={error}
        profile={profile}
        allergenInput={allergenInput}
        onProfileChange={handleProfileChange}
        onAllergenInputChange={handleAllergenInputChange}
        onAuthenticate={handleAuthenticate}
      />
    );
  }

  return (
    <div className="app-frame">
      <header className="app-topbar">
        <a className="brand-lockup" href="/" aria-label="Twiggy Genie home">
          <BrandMark />
          <span>Twiggy <b>Genie</b></span>
        </a>
        <div className="topbar-location">
          <span aria-hidden="true">⌖</span>
          <div>
            <small>Delivering to {profile.city}</small>
            <strong>{profile.delivery_address || "Add delivery address"}</strong>
          </div>
        </div>
        <nav className="topbar-actions" aria-label="Your cart and orders">
          <button
            type="button"
            className="btn"
            aria-pressed={rightPanel === "cart"}
            onClick={() => setRightPanel("cart")}
          >
            Cart <span className="topbar-count">{cart?.items.reduce((count, item) => count + item.quantity, 0) ?? 0}</span>
          </button>
          <button
            type="button"
            className="btn"
            aria-pressed={rightPanel === "orders"}
            onClick={() => setRightPanel("orders")}
          >
            Orders <span className="topbar-count">{orders.length}</span>
          </button>
        </nav>
        <div className="topbar-account"><span className="account-avatar">{accountEmail.slice(0, 1).toUpperCase() || "G"}</span><span>{accountEmail}</span></div>
      </header>
      <div className="app-shell">
      <ProfileBar
        profile={profile}
        allergenInput={allergenInput}
        hasToken={Boolean(token)}
        accountEmail={accountEmail}
        accountBusy={authBusy}
        profileBusy={profileBusy}
        mockMode={mockMode}
        onProfileChange={handleProfileChange}
        onSaveProfile={() => void handleSaveProfile()}
        onAllergenInputChange={handleAllergenInputChange}
        onToggleMock={setMockMode}
        onResetChat={resetChat}
        onSignOut={clearAccountSession}
        onDeleteAccount={() => void handleDeleteAccount()}
      />

      <main className="panel">
        <div className="panel-header">
          <div>
            <span className="panel-kicker">Your food, your way</span>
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
                  <h2>Good food is closer<br />than you think.</h2>
                  <p>Tell us what sounds good. We’ll find a favorite nearby.</p>
                </div>
              </section>
              <div className="welcome-section-title">
                <div><span className="panel-kicker">A little inspiration</span><h3>Pick your mood</h3></div>
                <span>Made for you</span>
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
                <span>Try asking</span>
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
                budget={profile.budget}
                isStreaming={loading && idx === messages.length - 1 && m.role === "assistant"}
                onAddDish={(dishId) => void handleAddDish(dishId)}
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

      <CartPanel
        section={rightPanel}
        cart={cart}
        orders={orders}
        previews={orderPreviews}
        busy={cartBusy}
        onRemoveItem={(dishId) => void handleRemoveDish(dishId)}
        onPreview={(restaurantId) => void handlePreviewOrder(restaurantId)}
        onPlaceOrder={(orderPreview, confirmed) => void handlePlaceOrder(orderPreview, confirmed)}
        onCancelOrder={(orderId) => void handleCancelOrder(orderId)}
      />
      </div>
    </div>
  );
}