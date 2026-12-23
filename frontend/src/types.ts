// Shared client-side types for profiles, accounts, chat, and orders.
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
}

export interface OrderPreview {
  confirmationId: string;
  restaurant?: string;
  subtotal?: number;
  etaMinutes?: number;
  highValueWarning?: boolean;
  summary?: string;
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
}