// Why this file exists: centralize authenticated HTTP calls and chat event parsing.
import type {
  AccountInfo,
  AccountSession,
  CartSnapshot,
  DishSearchFilters,
  DishSearchPage,
  OrderPreviewResponse,
  ChatMessage,
  OrderRecord,
  SseEvent,
  UserProfile,
} from "./types";

const configuredBaseUrl = import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";
const BASE_URL = /^https?:\/\//i.test(configuredBaseUrl)
  ? configuredBaseUrl
  : `https://${configuredBaseUrl}`;

async function readError(res: Response): Promise<string> {
  const text = await res.text().catch(() => "");
  if (!text) return `${res.status} ${res.statusText}`;
  try {
    const data = JSON.parse(text) as { detail?: unknown };
    if (typeof data.detail === "string") return data.detail;
    if (Array.isArray(data.detail)) {
      return data.detail
        .map((item) =>
          typeof item === "object" && item !== null && "msg" in item
            ? String(item.msg)
            : String(item),
        )
        .join(" ");
    }
  } catch {
    // Keep the response body visible when it is not JSON.
  }
  return text;
}

async function accountRequest<T>(
  path: string,
  method: "POST" | "GET" | "PUT" | "DELETE",
  body?: unknown,
  token?: string,
): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!res.ok) {
    throw new Error(await readError(res));
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export function signupAccount(
  credentials: { email: string; password: string } & UserProfile,
): Promise<AccountSession> {
  return accountRequest("/api/signup", "POST", credentials);
}

export function loginAccount(credentials: { email: string; password: string }): Promise<AccountSession> {
  return accountRequest("/api/login", "POST", credentials);
}

export function fetchAccount(token: string): Promise<AccountInfo> {
  return accountRequest("/api/account", "GET", undefined, token);
}

export function updateAccount(token: string, profile: UserProfile): Promise<AccountInfo> {
  return accountRequest("/api/account", "PUT", profile, token);
}

export function deleteAccount(token: string): Promise<void> {
  return accountRequest("/api/account", "DELETE", undefined, token);
}

export function fetchCart(token: string): Promise<CartSnapshot> {
  return accountRequest("/api/cart", "GET", undefined, token);
}

export function addCartItem(token: string, dishId: string): Promise<CartSnapshot> {
  return accountRequest("/api/cart/items", "POST", { dish_id: dishId, quantity: 1 }, token);
}

export function removeCartItem(token: string, dishId: string): Promise<CartSnapshot> {
  return accountRequest(`/api/cart/items/${encodeURIComponent(dishId)}`, "DELETE", undefined, token);
}

export function fetchOrders(token: string): Promise<OrderRecord[]> {
  return accountRequest("/api/orders", "GET", undefined, token);
}

export function fetchMoreDishes(token: string, filters: DishSearchFilters): Promise<DishSearchPage> {
  const query = new URLSearchParams({
    city: filters.city,
    diet: filters.diet,
    under_budget: String(filters.underBudget),
    sort_by: filters.sortBy,
    offset: String(filters.offset),
    limit: String(filters.limit),
  });
  if (filters.maxPrice !== null) query.set("max_price", String(filters.maxPrice));
  if (filters.minRating !== null) query.set("min_rating", String(filters.minRating));
  if (filters.restaurantId) query.set("restaurant_id", filters.restaurantId);
  return accountRequest(`/api/recommendations/dishes?${query}`, "GET", undefined, token);
}

export function previewRestaurantOrder(token: string, restaurantId: string): Promise<OrderPreviewResponse> {
  return accountRequest("/api/orders/preview", "POST", { restaurant_id: restaurantId }, token);
}

export function placeRestaurantOrder(
  token: string,
  confirmationId: string,
  confirmHighValue: boolean,
): Promise<{ order_id: string }> {
  return accountRequest(
    "/api/orders",
    "POST",
    { confirmation_id: confirmationId, confirm_high_value: confirmHighValue },
    token,
  );
}

export function cancelOrder(token: string, orderId: string): Promise<{ status: string }> {
  return accountRequest(`/api/orders/${encodeURIComponent(orderId)}/cancel`, "POST", {}, token);
}

export async function fetchEvalToken(profile: UserProfile): Promise<string> {
  const res = await fetch(`${BASE_URL}/api/eval/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(profile),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Token request failed (${res.status}): ${text || res.statusText}`);
  }
  const data = (await res.json()) as { token?: string };
  if (!data.token) {
    throw new Error("Backend did not return a token.");
  }
  return data.token;
}

export async function streamChat(
  token: string,
  messages: Array<{ role: "user" | "assistant"; content: string }>,
  onEvent: (event: SseEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const res = await fetch(`${BASE_URL}/api/chat`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ messages }),
    signal,
  });

  if (res.status === 401) {
    throw new Error("401 Unauthorized: Session token expired or invalid.");
  }
  if (!res.ok) {
    throw new Error(`Chat request failed: ${await readError(res)}`);
  }
  if (!res.body) {
    throw new Error("Empty SSE stream from /api/chat.");
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      try {
        onEvent(JSON.parse(payload) as SseEvent);
      } catch {
        // Ignore non-JSON SSE comments or keepalives
      }
    }
  }
}

export async function streamMockChat(
  profile: UserProfile,
  messages: ChatMessage[],
  onEvent: (event: SseEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const lastUser = messages.at(-1)?.content.toLowerCase() ?? "";
  const delay = (ms: number) =>
    new Promise<void>((resolve, reject) => {
      const t = setTimeout(resolve, ms);
      signal?.addEventListener("abort", () => {
        clearTimeout(t);
        reject(new DOMException("Aborted", "AbortError"));
      });
    });

  onEvent({ type: "tool", tool: "search_restaurants" });
  await delay(250);
  onEvent({ type: "tool", tool: "get_menu" });
  await delay(250);

  if (lastUser.includes("confirm")) {
    onEvent({ type: "tool", tool: "place_order" });
    await delay(200);
    onEvent({
      type: "done",
      reply: `Order placed for **${profile.delivery_address}** in ${profile.city}. Tracking ID: ORD-88412.`,
    });
    return;
  }

  const isHighValue = lastUser.includes("2000") || lastUser.includes("party") || profile.budget >= 2000;
  const reply = isHighValue
    ? `Found **Masala Kitchen 17** in ${profile.city} (${profile.diet}, excluding ${profile.allergens.join(", ") || "none"}).\n\nPreview subtotal is **INR 2,340** (above INR 2,000). Please explicitly re-confirm before I place this order.`
    : `Here are 2 open ${profile.diet} options in ${profile.city} within INR ${profile.budget}:\n\n1. **Millet Khichdi (Special)** — INR 270\n2. **Quinoa Salad** — INR 295`;

  for (const chunk of reply.match(/.{1,36}/g) ?? [reply]) {
    onEvent({ type: "token", delta: chunk });
    await delay(45);
  }

  onEvent({
    type: "done",
    requires_confirmation: true,
    confirmation_id: "conf_mock_9a1b2c",
    restaurant: "Masala Kitchen 17",
    subtotal: isHighValue ? 2340 : 295,
    eta_minutes: 32,
  });
}