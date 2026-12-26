// Why this file exists: render assistant/user messages and their actionable food recommendations.
import type {
  ChatMessage,
  DietType,
} from "../types";
import { getDishAllergenConflicts } from "../dishRecommendations";
import { RecommendationCards } from "./RecommendationCards";

interface Props {
  message: ChatMessage;
  budget: number;
  city: string;
  diet: DietType;
  allergens: string[];
  isStreaming?: boolean;
  onAddDish: (dishId: string) => void;
  onFollowUp: (prompt: string) => void;
}

export function MessageBubble({
  message,
  budget,
  city,
  diet,
  allergens,
  isStreaming,
  onAddDish,
  onFollowUp,
}: Props) {
  const hasDishRecommendations = message.recommendations?.some((item) => item.kind === "dish") ?? false;
  const excludedAllergens = new Set(message.excludedAllergens ?? []);
  for (const recommendation of message.recommendations ?? []) {
    if (recommendation.kind === "dish") {
      getDishAllergenConflicts(recommendation, allergens).forEach((allergen) => excludedAllergens.add(allergen));
    }
  }
  const excludedAllergenList = [...excludedAllergens].sort();
  return (
    <div className={`msg ${message.role}${hasDishRecommendations ? " has-dish-recommendations" : ""}`}>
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
      {excludedAllergenList.length > 0 && (
        <p className="allergen-exclusion-notice" role="status">
          {excludedAllergenList.length === 1
            ? `Excluded ${excludedAllergenList[0]}-containing dishes per your guardrails.`
            : `Excluded dishes containing ${excludedAllergenList.join(", ")} per your guardrails.`}
        </p>
      )}
      {message.recommendations && message.recommendations.length > 0 && (
        <RecommendationCards
          key={message.id}
          recommendations={message.recommendations}
          budget={budget}
          city={city}
          diet={diet}
          allergens={allergens}
          query={message.query ?? ""}
          onAddDish={onAddDish}
          onFollowUp={onFollowUp}
        />
      )}
    </div>
  );
}