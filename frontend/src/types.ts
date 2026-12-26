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
  recommendations?: Recommendation[];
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

export interface DishSearchFilters {
  city: string;
  diet: DietType;
  maxPrice: number | null;
  underBudget: boolean;
  minRating: number | null;
  restaurantId: string | null;
  sortBy: DishSortBy;
  offset: number;
  limit: number;
}

export interface DishSearchItem {
  id: string;
  dish_id: string;
  restaurant_id: string;
  name: string;
  diet_type: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  price_inr: number;
  prep_minutes: number;
  eta_minutes: number;
  distance_km: number | null;
  rating: number;
  restaurant_name: string;
  restaurant_rating: number;
  city: string;
  variant: string | null;
  allowed_for_profile: true;
  guardrail_reasons: string[];
}

export interface DishSearchPage {
  items: DishSearchItem[];
  total: number;
  offset: number;
  limit: number;
  next_offset: number;
  has_more: boolean;
}

export interface DishRecommendationPage {
  items: DishRecommendation[];
  total: number;
  next_offset: number;
  has_more: boolean;
}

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