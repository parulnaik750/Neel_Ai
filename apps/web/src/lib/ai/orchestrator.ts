import type {
  AIProviderId,
  ChatMessage,
  PendingConfirmation,
} from '@nova/shared';
import {
  appendChatMessage,
  createInstagramReel,
  createMeetingNote,
  createReminder,
  createTask,
  createYouTubeChannelItem,
  listChatMessages,
  listMemories,
  listReminders,
  listTasks,
  logActivity,
  saveMemory,
} from '@/lib/db';
import { generateAIResponse } from '@/lib/ai/providers';
import { parseStructuredPlan } from './plan-parser.ts';
import { matchLocalLaptopIntent } from './local-laptop-intent.ts';
import { fetchStockQuote } from '@/lib/services/stocks';
import { executeDesktopAgentCommand, pingDesktopAgent } from '@/lib/services/desktop-bridge';
import { containsSensitiveSecret } from '@/lib/security/sanitize';

export interface OrchestratorInput {
  userMessage: string;
  provider?: AIProviderId;
  language?: 'en-US' | 'hi-IN';
  personality?: 'professional' | 'friendly' | 'concise' | 'mentor';
  desktopAgentUrl?: string;
}

export interface OrchestratorResult {
  assistantMessage: ChatMessage;
  pendingConfirmations: PendingConfirmation[];
  suggestedModule?: string;
}

const DESTRUCTIVE_DESKTOP_ACTIONS = new Set([
  'delete_file',
  'overwrite_file',
  'run_command',
  'close_app',
  'lock_screen',
]);

function buildSystemPrompt(params: {
  memoriesText: string;
  tasksText: string;
  remindersText: string;
  language: 'en-US' | 'hi-IN';
  personality: string;
  desktopReachable: boolean;
}): string {
  const langInstruction =
    params.language === 'hi-IN'
      ? 'ALWAYS write your "reply" in proper, natural, conversational Devanagari Hindi (हिन्दी लिपि में, जैसे: "नमस्ते, मैं अभी क्रोम खोल रहा हूँ।") with natural masculine/neutral phrasing ("कर रहा हूँ", "खोल दिया है"). NEVER write Hindi in Roman/English letters (Hinglish) because the voice synthesizer needs Devanagari script to pronounce Hindi properly! Only use English if the user explicitly asks to speak in English.'
      : 'Respond in natural, warm, intelligent English — or if the user speaks/writes in Hindi or Hinglish, reply in proper Devanagari Hindi (हिन्दी) so voice synthesis pronounces it naturally.';

  return `You are NOVA, a futuristic voice-controlled AI Core operating the user's Windows laptop (no human persona—pure intelligent voice core).
Personality style: ${params.personality}.
${langInstruction}
Understand natural spoken Hindi, Hinglish, and English laptop commands effortlessly (e.g. "Chrome khol do", "Awaz tez karo", "Gaana pause karo", "Desktop files dikhao", "Battery kitni hai", "VS Code kholo", "Screenshot lo").

You coordinate specialized agents: MainAssistantAgent, DesktopAgent, BrowserAgent, TaskAgent, ReminderAgent, MemoryAgent, MeetingAgent, CodingAgent, StudyAgent.

Current User Long-Term Memories:
${params.memoriesText || 'None stored yet.'}

Active Tasks Summary:
${params.tasksText || 'No active tasks.'}

Upcoming Reminders:
${params.remindersText || 'No active reminders.'}

Local Windows Laptop Bridge Status: ${params.desktopReachable ? 'CONNECTED (ready to execute spoken laptop, app, volume, media, window, file, and browser commands immediately)' : 'NOT RUNNING (if the user asks to control apps, volume, files, or browser, explain honestly that the local Windows Laptop Bridge is offline and tell them to run `npm run agent`)'}.

SECURITY RULES:
- NEVER store passwords, API keys, or secrets into memory.
- NEVER fabricate completed actions. Only claim a laptop action happened if you emit a desktop_action toolCall and it succeeds.
- For deleting/overwriting files, closing apps, locking screen, or running shell commands, emit desktop_action and ask the user to approve it in the confirmation prompt.

Output STRICT JSON matching this schema (no markdown fences):
{
  "reply": "Natural conversational spoken response as NOVA (concise 1-4 sentences, unless detailed code/study explanation is requested).",
  "agent": "MainAssistantAgent | DesktopAgent | BrowserAgent | TaskAgent | ReminderAgent | MemoryAgent | MeetingAgent | CodingAgent | StudyAgent",
  "gesture": "neutral | greeting | explaining | thinking | confirming",
  "expression": "calm | friendly | focused | confident | empathetic",
  "suggestedModule": "optional module id like dashboard, files, browser, coding, study, tasks, reminders, calendar, memory, apps, settings",
  "toolCalls": [
    {
      "tool": "desktop_action | create_task | create_reminder | save_memory | create_meeting_note",
      "args": {}
    }
  ]
}

Tool args reference:
- desktop_action: { "action": "<action_name>", "params": object }
  Supported Windows laptop actions:
  * open_app: { "name": "chrome"|"edge"|"vscode"|"notepad"|"calculator"|"explorer"|"terminal"|"settings"|"spotify"|"vlc"|"whatsapp"|"word"|"excel"|... }
  * close_app: { "name": string } (requires approval)
  * list_windows: {}
  * focus_window: { "title": string }
  * minimize_window: { "title"?: string, "all"?: boolean } (omit title to minimize active window, or set all:true to minimize all)
  * maximize_window: { "title"?: string }
  * type_text: { "text": string, "target_app"?: "code"|"notepad"|"chrome"|string, "press_enter"?: boolean }
  * press_shortcut: { "keys": "ctrl+s"|"ctrl+c"|"ctrl+v"|"ctrl+a"|"ctrl+z"|"ctrl+w"|"ctrl+t"|"alt+tab"|"win+d"|"enter"|"escape" }
  * volume_up: { "steps"?: number }
  * volume_down: { "steps"?: number }
  * volume_mute: {}
  * media_play_pause: {}
  * media_next: {}
  * media_prev: {}
  * system_stats: {} (CPU, RAM, Disk, Battery %)
  * list_files: { "path"?: "Desktop"|"Downloads"|"Documents"|string }
  * open_folder: { "path"?: "Desktop"|"Downloads"|"Documents"|string } (opens Windows File Explorer + lists files)
  * search_files: { "query": string, "path"?: string }
  * create_folder: { "path": string }
  * open_file: { "path": string }
  * read_file: { "path": string }
  * create_document: { "path": string, "content": string }
  * open_vscode: { "path"?: string }
  * take_screenshot: {}
  * open_url: { "url": string }
  * search_web: { "query": string, "engine"?: "google"|"youtube" }
  * delete_file: { "path": string } (requires approval)
  * lock_screen: {} (requires approval)
- create_task: { "title": string, "description"?: string, "priority"?: "low"|"medium"|"high"|"urgent", "dueDate"?: string }
- create_reminder: { "title": string, "remindAt": ISO8601 datetime string, "category"?: "general"|"meeting"|"task"|"health"|"finance" }
- save_memory: { "category": "preference"|"project"|"workflow"|"learning"|"fact", "key": string, "content": string, "importance"?: "low"|"medium"|"high" }
- create_meeting_note: { "title": string, "rawNotes": string, "participants"?: string[], "actionItems"?: string[] }`;
}

export async function runNovaOrchestrator(
  input: OrchestratorInput
): Promise<OrchestratorResult> {
  const userText = input.userMessage.trim();
  const userMsg: ChatMessage = {
    id: crypto.randomUUID(),
    role: 'user',
    content: userText,
    createdAt: new Date().toISOString(),
  };
  await appendChatMessage(userMsg);

  const [memories, tasks, reminders, history, desktopStatus] = await Promise.all([
    listMemories(),
    listTasks(),
    listReminders(),
    listChatMessages(16),
    pingDesktopAgent(input.desktopAgentUrl),
  ]);

  const memoriesText = memories
    .slice(0, 12)
    .map((m) => `- [${m.category}] ${m.key}: ${m.content}`)
    .join('\n');
  const tasksText = tasks
    .filter((t) => t.status !== 'done')
    .slice(0, 8)
    .map((t) => `- [${t.priority}] ${t.title} (${t.status})`)
    .join('\n');
  const remindersText = reminders
    .filter((r) => !r.completed)
    .slice(0, 6)
    .map((r) => `- ${r.title} at ${r.remindAt}`)
    .join('\n');

  const systemPrompt = buildSystemPrompt({
    memoriesText,
    tasksText,
    remindersText,
    language: input.language ?? 'hi-IN',
    personality: input.personality ?? 'friendly',
    desktopReachable: desktopStatus.reachable,
  });

  await logActivity({
    agent: 'Orchestrator',
    action: 'Analyzing user intent',
    status: 'running',
    detail: userText.slice(0, 100),
  });

  let plan;
  try {
    const aiRes = await generateAIResponse({
      provider: input.provider ?? 'gemini',
      systemPrompt,
      messages: history.map((m) => ({ role: m.role, content: m.content })),
      jsonMode: true,
      temperature: 0.5,
    });

    plan = parseStructuredPlan(aiRes.text);
  } catch (err) {
    // If Gemini is temporarily overloaded (503/429), fall back to instant local Hindi/English laptop command parser
    const localPlan = matchLocalLaptopIntent(userText);
    if (localPlan) {
      plan = localPlan;
    } else {
      const errMsg = err instanceof Error ? err.message : 'AI provider unavailable';
      await logActivity({
        agent: 'Orchestrator',
        action: 'AI generation failed',
        status: 'error',
        detail: errMsg,
      });
      const fallbackMsg: ChatMessage = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: `AI इंजन अभी व्यस्त है (${errMsg.slice(0, 120)})। कृपया एक सेकंड बाद फिर से बोलें।`,
        agent: 'Orchestrator',
        gesture: 'neutral',
        expression: 'empathetic',
        createdAt: new Date().toISOString(),
      };
      await appendChatMessage(fallbackMsg);
      return { assistantMessage: fallbackMsg, pendingConfirmations: [] };
    }
  }

  const toolActions: NonNullable<ChatMessage['toolActions']> = [];
  const pendingConfirmations: PendingConfirmation[] = [];
  const stockNotes: string[] = [];
  const desktopNotes: string[] = [];

  for (const call of plan.toolCalls ?? []) {
    try {
      if (call.tool === 'create_task') {
        const title = String(call.args.title ?? '').trim();
        if (title) {
          const created = await createTask({
            title,
            description: String(call.args.description ?? ''),
            priority: (call.args.priority as 'low' | 'medium' | 'high' | 'urgent') ?? 'medium',
            dueDate: call.args.dueDate ? String(call.args.dueDate) : null,
          });
          toolActions.push({
            tool: 'TaskAgent.create_task',
            status: 'completed',
            summary: `Created task "${created.title}" (${created.priority})`,
          });
        }
      } else if (call.tool === 'create_reminder') {
        const title = String(call.args.title ?? '').trim();
        const remindAt = String(
          call.args.remindAt ?? new Date(Date.now() + 3600_000).toISOString()
        );
        if (title) {
          const rem = await createReminder({
            title,
            remindAt,
            category: (call.args.category as 'general' | 'meeting' | 'task' | 'health' | 'finance') ?? 'general',
          });
          toolActions.push({
            tool: 'ReminderAgent.create_reminder',
            status: 'completed',
            summary: `Scheduled reminder "${rem.title}" for ${rem.remindAt}`,
          });
        }
      } else if (call.tool === 'save_memory') {
        const content = String(call.args.content ?? '').trim();
        const key = String(call.args.key ?? 'user_note').trim();
        if (content && !containsSensitiveSecret(content)) {
          await saveMemory({
            category: (call.args.category as 'preference' | 'project' | 'workflow' | 'learning' | 'fact') ?? 'fact',
            key,
            content,
            importance: (call.args.importance as 'low' | 'medium' | 'high') ?? 'medium',
          });
          toolActions.push({
            tool: 'MemoryAgent.save_memory',
            status: 'completed',
            summary: `Saved memory "${key}"`,
          });
        }
      } else if (call.tool === 'create_meeting_note') {
        const title = String(call.args.title ?? 'Meeting Notes').trim();
        const rawNotes = String(call.args.rawNotes ?? userText);
        const created = await createMeetingNote({
          title,
          meetingDate: new Date().toISOString(),
          participants: Array.isArray(call.args.participants)
            ? call.args.participants.map(String)
            : [],
          rawNotes,
          summary: rawNotes.slice(0, 240),
          actionItems: Array.isArray(call.args.actionItems)
            ? call.args.actionItems.map(String)
            : [],
        });
        toolActions.push({
          tool: 'MeetingAgent.create_meeting_note',
          status: 'completed',
          summary: `Saved meeting note "${created.title}"`,
        });
      } else if (call.tool === 'fetch_stock_quote') {
        const symbol = String(call.args.symbol ?? '').trim();
        if (symbol) {
          const quote = await fetchStockQuote(symbol);
          stockNotes.push(
            `${quote.symbol} (${quote.name}): ${quote.price} ${quote.currency} (${quote.change >= 0 ? '+' : ''}${quote.change}, ${quote.changePercent}%)`
          );
          toolActions.push({
            tool: 'StockAgent.fetch_stock_quote',
            status: 'completed',
            summary: `Fetched live quote for ${quote.symbol}: ${quote.price} ${quote.currency}`,
          });
        }
      } else if (call.tool === 'add_youtube_idea') {
        const title = String(call.args.title ?? '').trim();
        if (title) {
          const created = await createYouTubeChannelItem({
            title,
            scriptOutline: String(call.args.scriptOutline ?? ''),
            tags: Array.isArray(call.args.tags) ? call.args.tags.map(String) : [],
          });
          toolActions.push({
            tool: 'YouTubeAgent.add_youtube_idea',
            status: 'completed',
            summary: `Added YouTube pipeline item "${created.title}"`,
          });
        }
      } else if (call.tool === 'prepare_instagram_reel') {
        const topic = String(call.args.topic ?? 'Daily Psychology Insight').trim();
        const created = await createInstagramReel({
          topic,
          hook: String(call.args.hook ?? ''),
          script: String(call.args.script ?? ''),
          voiceoverScript: String(call.args.voiceoverScript ?? call.args.script ?? ''),
          subtitles: [
            { startSec: 0, endSec: 4, text: String(call.args.hook ?? topic) },
          ],
          visualDirections: String(
            call.args.visualDirections ?? 'Dark minimal 9:16 portrait typography & subtle atmospheric B-roll'
          ),
          musicSuggestion: 'Royalty-Free Ambient Minimal Piano',
          caption: String(call.args.caption ?? topic),
          hashtags: Array.isArray(call.args.hashtags)
            ? call.args.hashtags.map(String)
            : ['#Astitva', '#Psychology', '#HumanBehaviour'],
          coverConcept: String(call.args.coverConcept ?? 'Minimalist neon text over dark portrait'),
          status: 'ready_for_approval',
          scheduledFor: null,
          publishedAt: null,
          publishNote: 'Awaiting explicit approval in Instagram Reels tab.',
        });
        toolActions.push({
          tool: 'InstagramAgent.prepare_daily_reel',
          status: 'needs_approval',
          summary: `Prepared Reel "${created.topic}" — awaiting your approval in Instagram Reels`,
        });
      } else if (call.tool === 'desktop_action') {
        const action = String(call.args.action ?? '');
        const params = (call.args.params as Record<string, unknown>) ?? {};
        if (!desktopStatus.reachable) {
          toolActions.push({
            tool: `DesktopAgent.${action}`,
            status: 'failed',
            summary: 'Windows Laptop Bridge is offline. Run `npm run agent` to connect laptop controls.',
          });
          desktopNotes.push('Laptop Bridge is offline (run `npm run agent` locally to enable laptop control).');
        } else if (DESTRUCTIVE_DESKTOP_ACTIONS.has(action)) {
          pendingConfirmations.push({
            id: crypto.randomUUID(),
            actionType: action,
            title: `Approve Windows Action: ${action}`,
            description: `NOVA requests permission to run "${action}" on your local Windows laptop.`,
            payload: { action, params },
            createdAt: new Date().toISOString(),
          });
          toolActions.push({
            tool: `DesktopAgent.${action}`,
            status: 'needs_approval',
            summary: `Awaiting user approval for ${action}`,
          });
        } else {
          const res = await executeDesktopAgentCommand(action, params, input.desktopAgentUrl);
          if (res.ok && res.result && typeof res.result === 'object') {
            const r = res.result as Record<string, unknown>;
            if (action === 'system_stats') {
              const bat = r.battery as { percent?: number; charging?: boolean } | null;
              if ((input.language ?? 'hi-IN') === 'hi-IN') {
                desktopNotes.push(
                  `सीपीयू: ${r.cpu_percent}%, रैम: ${r.ram_percent}% (${r.ram_used_gb}/${r.ram_total_gb} GB)${
                    bat ? `, बैटरी: ${bat.percent}%${bat.charging ? ' (चार्ज हो रही है)' : ''}` : ''
                  }`
                );
              } else {
                desktopNotes.push(
                  `CPU: ${r.cpu_percent}%, RAM: ${r.ram_percent}% (${r.ram_used_gb}/${r.ram_total_gb} GB)${
                    bat ? `, Battery: ${bat.percent}%${bat.charging ? ' (Charging)' : ''}` : ''
                  }`
                );
              }
            } else if ((action === 'list_files' || action === 'open_folder') && Array.isArray(r.entries)) {
              const names = (r.entries as Array<{ name: string; is_dir: boolean }>)
                .slice(0, 8)
                .map((e) => (e.is_dir ? `[${e.name}]` : e.name));
              desktopNotes.push(
                (input.language ?? 'hi-IN') === 'hi-IN'
                  ? `फोल्डर की फाइल्स: ${names.join(', ')}`
                  : `Files in ${String(r.path ?? '')}: ${names.join(', ')}`
              );
            } else if (action === 'list_windows' && Array.isArray(r.windows)) {
              const titles = (r.windows as Array<{ MainWindowTitle?: string }>)
                .slice(0, 6)
                .map((w) => w.MainWindowTitle)
                .filter(Boolean);
              desktopNotes.push(
                (input.language ?? 'hi-IN') === 'hi-IN'
                  ? `खुली हुई विंडोज़: ${titles.join(' | ')}`
                  : `Open windows: ${titles.join(' | ')}`
              );
            } else if (action === 'take_screenshot' && r.saved_to) {
              desktopNotes.push(
                (input.language ?? 'hi-IN') === 'hi-IN'
                  ? `स्क्रीनशॉट सेव हो गया है।`
                  : `Screenshot saved to ${String(r.saved_to)}`
              );
            }
          }
          toolActions.push({
            tool: `DesktopAgent.${action}`,
            status: res.ok ? 'completed' : 'failed',
            summary: res.ok
              ? `Executed ${action} on Windows Laptop`
              : res.error ?? `Failed ${action}`,
          });
        }
      }
    } catch (toolErr) {
      toolActions.push({
        tool: call.tool,
        status: 'failed',
        summary: toolErr instanceof Error ? toolErr.message : 'Tool execution error',
      });
    }
  }

  let finalReply = plan.reply || 'Ready to assist.';
  if (desktopNotes.length > 0) {
    finalReply = `${finalReply}\n\n${desktopNotes.join('\n')}`;
  }
  if (stockNotes.length > 0) {
    finalReply = `${finalReply}\n\nLive Market Snapshot:\n${stockNotes.join('\n')}`;
  }

  const assistantMsg: ChatMessage = {
    id: crypto.randomUUID(),
    role: 'assistant',
    content: finalReply,
    agent: plan.agent || 'MainAssistantAgent',
    gesture: plan.gesture || 'explaining',
    expression: plan.expression || 'friendly',
    toolActions: toolActions.length > 0 ? toolActions : undefined,
    createdAt: new Date().toISOString(),
  };

  await appendChatMessage(assistantMsg);
  await logActivity({
    agent: assistantMsg.agent ?? 'MainAssistantAgent',
    action: toolActions.length > 0 ? toolActions[0].summary : 'Responded to user',
    status: 'success',
  });

  return {
    assistantMessage: assistantMsg,
    pendingConfirmations,
    suggestedModule: plan.suggestedModule,
  };
}
