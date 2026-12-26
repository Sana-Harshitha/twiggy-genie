// Why this file exists: define the typed data contracts shared by the UI and backend API.
export type DietType = "veg" | "jain" | "eggetarian" | "nonveg";

export interface UserProfile {
  diet: DietType;
  allergens: string[];
  city: string;
  budget: number;
  delivery_address: string;
}

export interface AccountSession extends UserProfile {
  token: string;
  email: string;
}

export interface AccountInfo extends UserProfile {
  email: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  tools: string[];
  query?: string;
  recommendations?: Recommendation[];
  excludedAllergens?: string[];
}

export interface CartItem {
  dish_id: string;
  name: string;
  restaurant_id: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  prep_minutes: number;
}

export interface CartRestaurantGroup {
  restaurant_id: string;
  restaurant_name: string;
  city: string;
  items: CartItem[];
  subtotal: number;
  eta_minutes: number;
  requires_high_value_confirm: boolean;
}

export interface CartSnapshot {
  user_id: number;
  restaurant_id: string | null;
  items: CartItem[];
  groups: CartRestaurantGroup[];
  subtotal: number;
  requires_high_value_confirm: boolean;
}

export interface OrderPreview {
  confirmationId: string;
  restaurantId: string;
  restaurant?: string;
  deliveryAddress: string;
  items: CartItem[];
  subtotal?: number;
  etaMinutes?: number;
  highValueWarning?: boolean;
}

export interface OrderPreviewResponse {
  confirmation_id: string;
  restaurant_id: string;
  restaurant_name: string;
  delivery_address: string;
  items: CartItem[];
  subtotal: number;
  eta_minutes: number;
  requires_high_value_confirm: boolean;
}

export interface OrderRecord {
  order_id: string;
  restaurant_id: string;
  restaurant_name: string;
  items: CartItem[];
  total_amount: number;
  delivery_address: string;
  eta_minutes: number;
  status: string;
  placed_at: string | null;
}

export interface RestaurantRecommendation {
  kind: "restaurant";
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  etaMinutes: number | null;
  isOpen: boolean;
  priceBand: number;
}

export interface DishRecommendation {
  kind: "dish";
  id: string;
  dishId: string;
  name: string;
  restaurantId: string;
  restaurantName: string;
  city: string;
  price: number | null;
  etaMinutes: number | null;
  distanceKm: number | null;
  rating: number;
  restaurantRating: number;
  dietType: "veg" | "egg" | "nonveg" | "unknown";
  jainFriendly: boolean;
  spiceLevel: number | null;
  prepMinutes: number | null;
  allergens: string[];
  variant: string | null;
  allowed: boolean;
  guardrailReasons: string[];
}

export type Recommendation = RestaurantRecommendation | DishRecommendation;
export type DishSortBy = "relevance" | "price-asc" | "price-desc" | "eta" | "rating";

export interface AgentToolResult {
  tool: string;
  args?: Record<string, unknown>;
  result: unknown;
}

export interface SseEvent {
  type?: string;
  delta?: string;
  reply?: string;
  detail?: string;
  tool?: string;
  tool_name?: string;
  requires_confirmation?: boolean;
  confirmation_id?: string | null;
  subtotal?: number;
  eta_minutes?: number;
  restaurant?: string;
  order_id?: string;
  tool_results?: AgentToolResult[];
}