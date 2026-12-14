import type { StructuredAgentPlan } from './plan-parser.ts';

/**
 * Zero-latency deterministic parser for direct Hindi/Hinglish/English Windows laptop commands.
 * Used as a resilient fallback when the cloud LLM encounters a transient 503/429 spike
 * so core laptop controls keep working offline/during API spikes.
 */
export function matchLocalLaptopIntent(rawInput: string): StructuredAgentPlan | null {
  const text = rawInput.trim();
  const lower = text.toLowerCase();

  // 1. Minimize / Maximize windows
  if (/(minimize|मिनीमाइज|छोटा कर|chhota kar|desktop dikhao)/i.test(text)) {
    const all = /(all|sab|sabhi|सारी|सभी|सब|desktop)/i.test(text);
    const appMatch = lower.match(/(chrome|vscode|vs code|notepad|explorer|spotify|edge)/);
    return {
      reply: all
        ? 'मैं सभी विंडोज़ मिनीमाइज कर रहा हूँ।'
        : 'मैं विंडो मिनीमाइज कर रहा हूँ।',
      agent: 'DesktopAgent',
      gesture: 'confirming',
      expression: 'friendly',
      toolCalls: [
        {
          tool: 'desktop_action',
          args: {
            action: 'minimize_window',
            params: all ? { all: true } : appMatch ? { title: appMatch[1] } : {},
          },
        },
      ],
    };
  }

  if (/(maximize|मैक्सिमाइज|बड़ा कर|bada kar|full screen)/i.test(text)) {
    const appMatch = lower.match(/(chrome|vscode|vs code|notepad|explorer|spotify|edge)/);
    return {
      reply: 'मैं विंडो मैक्सिमाइज कर रहा हूँ।',
      agent: 'DesktopAgent',
      gesture: 'confirming',
      expression: 'friendly',
      toolCalls: [
        {
          tool: 'desktop_action',
          args: {
            action: 'maximize_window',
            params: appMatch ? { title: appMatch[1] } : {},
          },
        },
      ],
    };
  }

  // 2. Type text into VS Code / Notepad / active window
  const typeMatch = text.match(
    /(?:type|लिखो|टाइप करो|likho|type karo)\s+["']?(.+?)["']?$/i
  );
  if (typeMatch && typeMatch[1]?.trim()) {
    const targetApp = /(vs\s*code|vscode|वीएस कोड)/i.test(text)
      ? 'code'
      : /(notepad|नोटपैड)/i.test(text)
        ? 'notepad'
        : undefined;
    return {
      reply: targetApp
        ? `मैं ${targetApp === 'code' ? 'वीएस कोड' : targetApp} में टाइप कर रहा हूँ।`
        : 'मैं अभी टाइप कर रहा हूँ।',
      agent: 'DesktopAgent',
      gesture: 'confirming',
      expression: 'focused',
      toolCalls: [
        {
          tool: 'desktop_action',
          args: {
            action: 'type_text',
            params: { text: typeMatch[1].trim(), ...(targetApp ? { target_app: targetApp } : {}) },
          },
        },
      ],
    };
  }

  // 3. Open folder / list folder
  if (/(folder|फोल्डर|files|फाइल्स|desktop|डाउनलोड|downloads|documents)/i.test(text)) {
    const targetPath = /(downloads|डाउनलोड)/i.test(text)
      ? 'Downloads'
      : /(documents|डॉक्यूमेंट)/i.test(text)
        ? 'Documents'
        : 'Desktop';
    const openExplorer = /(khol|open|खोल|देखना|dekhna)/i.test(text);
    return {
      reply: `मैं ${targetPath} फोल्डर खोलकर फाइल्स दिखा रहा हूँ।`,
      agent: 'DesktopAgent',
      gesture: 'confirming',
      expression: 'friendly',
      toolCalls: [
        {
          tool: 'desktop_action',
          args: {
            action: openExplorer ? 'open_folder' : 'list_files',
            params: { path: targetPath },
          },
        },
      ],
    };
  }

  // 4. Open common apps
  const openVerbs = /(open|khol|खोल|launch|start|chalu|चलाओ)/i.test(text);
  if (openVerbs) {
    const appPatterns: Array<[RegExp, string, string]> = [
      [/(chrome|क्रोम)/i, 'chrome', 'क्रोम'],
      [/(vs\s*code|vscode|वीएस\s*कोड)/i, 'vscode', 'वीएस कोड'],
      [/(notepad|नोटपैड)/i, 'notepad', 'नोटपैड'],
      [/(calculator|calc|कैलकुलेटर)/i, 'calculator', 'कैलकुलेटर'],
      [/(explorer|फ़ाइल|फाइल)/i, 'explorer', 'फ़ाइल एक्सप्लोरर'],
      [/(settings|सेटिंग)/i, 'settings', 'सेटिंग्स'],
      [/(spotify|स्पॉटिफ़ाई)/i, 'spotify', 'स्पॉटिफ़ाई'],
      [/(edge|एज)/i, 'edge', 'माइक्रोसॉफ्ट एज'],
      [/(terminal|टर्मिनल|powershell)/i, 'terminal', 'टर्मिनल'],
    ];
    for (const [re, appId, labelHi] of appPatterns) {
      if (re.test(text)) {
        return {
          reply: `मैं अभी ${labelHi} खोल रहा हूँ।`,
          agent: 'DesktopAgent',
          gesture: 'confirming',
          expression: 'friendly',
          toolCalls: [
            {
              tool: 'desktop_action',
              args: { action: 'open_app', params: { name: appId } },
            },
          ],
        };
      }
    }
  }

  // 5. Volume & media controls
  if (/(volume.*(up|badha|tez)|awaz.*(tez|badha)|आवाज़.*बढ़ा|आवाज.*तेज)/i.test(text)) {
    return {
      reply: 'मैं वॉल्यूम बढ़ा रहा हूँ।',
      agent: 'DesktopAgent',
      gesture: 'confirming',
      expression: 'friendly',
      toolCalls: [{ tool: 'desktop_action', args: { action: 'volume_up', params: { steps: 6 } } }],
    };
  }
  if (/(volume.*(down|kam|low)|awaz.*(kam|dhima)|आवाज़.*कम|आवाज.*धीमी)/i.test(text)) {
    return {
      reply: 'मैं वॉल्यूम कम कर रहा हूँ।',
      agent: 'DesktopAgent',
      gesture: 'confirming',
      expression: 'friendly',
      toolCalls: [{ tool: 'desktop_action', args: { action: 'volume_down', params: { steps: 6 } } }],
    };
  }
  if (/(mute|म्यूट|awaz band|आवाज़ बंद)/i.test(text)) {
    return {
      reply: 'मैं वॉल्यूम म्यूट टॉगल कर रहा हूँ।',
      agent: 'DesktopAgent',
      gesture: 'confirming',
      expression: 'friendly',
      toolCalls: [{ tool: 'desktop_action', args: { action: 'volume_mute', params: {} } }],
    };
  }
  if (/(pause|play|गाना रोको|गाना चलाओ|gaana)/i.test(text)) {
    return {
      reply: 'मैं मीडिया प्ले/पॉज़ कर रहा हूँ।',
      agent: 'DesktopAgent',
      gesture: 'confirming',
      expression: 'friendly',
      toolCalls: [{ tool: 'desktop_action', args: { action: 'media_play_pause', params: {} } }],
    };
  }

  // 6. System stats & screenshot
  if (/(battery|बैटरी|ram|रैम|cpu|सीपीयू|system)/i.test(text)) {
    return {
      reply: 'मैं आपके लैपटॉप की बैटरी, सीपीयू और रैम चेक कर रहा हूँ।',
      agent: 'DesktopAgent',
      gesture: 'explaining',
      expression: 'focused',
      toolCalls: [{ tool: 'desktop_action', args: { action: 'system_stats', params: {} } }],
    };
  }
  if (/(screenshot|स्क्रीनशॉट)/i.test(text)) {
    return {
      reply: 'मैं अभी स्क्रीनशॉट ले रहा हूँ।',
      agent: 'DesktopAgent',
      gesture: 'confirming',
      expression: 'friendly',
      toolCalls: [{ tool: 'desktop_action', args: { action: 'take_screenshot', params: {} } }],
    };
  }

  return null;
}
