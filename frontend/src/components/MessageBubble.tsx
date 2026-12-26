// Why this file exists: render assistant/user messages and their actionable food recommendations.
import type {
  ChatMessage,
  DietType,
  DishRecommendationPage,
  DishSearchFilters,
} from "../types";
import { RecommendationCards } from "./RecommendationCards";

interface Props {
  message: ChatMessage;
  budget: number;
  city: string;
  diet: DietType;
  allergens: string[];
  canFetchFromDb: boolean;
  onFetchMoreDishes: (
    filters: Omit<DishSearchFilters, "city" | "diet">,
  ) => Promise<DishRecommendationPage>;
  isStreaming?: boolean;
  onAddDish: (dishId: string) => void;
}

export function MessageBubble({
  message,
  budget,
  city,
  diet,
  allergens,
  canFetchFromDb,
  onFetchMoreDishes,
  isStreaming,
  onAddDish,
}: Props) {
  return (
    <div className={`msg ${message.role}`}>
      {message.role === "assistant" && message.tools.length > 0 && (
        <div className="chip-row" style={{ marginTop: 0 }}>
          {message.tools.map((t, idx) => (
            <span key={`${t}-${idx}`} className="chip tool">
              {t}
            </span>
          ))}
        </div>
      )}
      <div className="bubble">
        {message.content || (isStreaming ? "Thinking..." : "")}
      </div>
      {message.recommendations && message.recommendations.length > 0 && (
        <RecommendationCards
          key={message.id}
          recommendations={message.recommendations}
          budget={budget}
          city={city}
          diet={diet}
          allergens={allergens}
          canFetchFromDb={canFetchFromDb}
          onFetchMoreDishes={onFetchMoreDishes}
          onAddDish={onAddDish}
        />
      )}
    </div>
  );
}