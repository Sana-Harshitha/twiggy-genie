// Renders a chat message and any associated tool activity.
import type { ChatMessage } from "../types";

interface Props {
  message: ChatMessage;
  isStreaming?: boolean;
}

export function MessageBubble({ message, isStreaming }: Props) {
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
    </div>
  );
}