import type { AvatarExpression, AvatarGesture } from '@nova/shared';

export interface PlannedToolCall {
  tool:
    | 'create_task'
    | 'create_reminder'
    | 'save_memory'
    | 'create_meeting_note'
    | 'fetch_stock_quote'
    | 'add_youtube_idea'
    | 'prepare_instagram_reel'
    | 'desktop_action';
  args: Record<string, unknown>;
}

export interface StructuredAgentPlan {
  reply: string;
  agent: string;
  gesture: AvatarGesture;
  expression: AvatarExpression;
  suggestedModule?: string;
  toolCalls?: PlannedToolCall[];
}

/**
 * Parses JSON output from the AI provider and falls back gracefully to plain
 * conversational text if the model returns natural language instead of strict JSON.
 */
export function parseStructuredPlan(rawText: string): StructuredAgentPlan {
  const cleaned = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    const parsed = JSON.parse(cleaned) as Partial<StructuredAgentPlan>;
    if (parsed && typeof parsed === 'object' && typeof parsed.reply === 'string') {
      return {
        reply: parsed.reply,
        agent: parsed.agent || 'MainAssistantAgent',
        gesture: parsed.gesture || 'explaining',
        expression: parsed.expression || 'friendly',
        suggestedModule: parsed.suggestedModule,
        toolCalls: Array.isArray(parsed.toolCalls) ? parsed.toolCalls : [],
      };
    }
  } catch {
    // Try extracting embedded JSON object if surrounded by text
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        const sub = JSON.parse(cleaned.slice(start, end + 1)) as Partial<StructuredAgentPlan>;
        if (sub && typeof sub === 'object' && typeof sub.reply === 'string') {
          return {
            reply: sub.reply,
            agent: sub.agent || 'MainAssistantAgent',
            gesture: sub.gesture || 'explaining',
            expression: sub.expression || 'friendly',
            suggestedModule: sub.suggestedModule,
            toolCalls: Array.isArray(sub.toolCalls) ? sub.toolCalls : [],
          };
        }
      } catch {
        // Fall through to plain conversational reply
      }
    }
  }

  return {
    reply: cleaned || 'मैं सुन रहा हूँ, बताइए क्या करना है?',
    agent: 'MainAssistantAgent',
    gesture: 'explaining',
    expression: 'friendly',
    toolCalls: [],
  };
}
