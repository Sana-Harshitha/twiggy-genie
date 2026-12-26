// Why this file exists: render assistant/user messages and their actionable food recommendations.
import type { ChatMessage } from "../types";
import { RecommendationCards } from "./RecommendationCards";

interface Props {
  message: ChatMessage;
  budget: number;
  isStreaming?: boolean;
  onAddDish: (dishId: string) => void;
}

export function MessageBubble({ message, budget, isStreaming, onAddDish }: Props) {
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
        <RecommendationCards recommendations={message.recommendations} budget={budget} onAddDish={onAddDish} />
      )}
    </div>
  );
}