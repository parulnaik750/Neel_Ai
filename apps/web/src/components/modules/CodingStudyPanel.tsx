'use client';

import React, { useState } from 'react';
import { BookOpen, Code2, Sparkles } from 'lucide-react';
import { useNovaStore } from '@/store/nova-store';

export function CodingPanel() {
  const aiProvider = useNovaStore((s) => s.aiProvider);
  const [mode, setMode] = useState<'generate' | 'debug' | 'explain' | 'refactor' | 'readme' | 'tests'>('generate');
  const [language, setLanguage] = useState('Python');
  const [prompt, setPrompt] = useState('');
  const [code, setCode] = useState('');
  const [output, setOutput] = useState('');
  const [loading, setLoading] = useState(false);

  const run = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    setLoading(true);
    try {
      const res = await fetch('/api/coding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          language,
          prompt,
          code: code || undefined,
          provider: aiProvider,
        }),
      });
      const data = (await res.json()) as { output?: string; error?: string };
      setOutput(data.output ?? data.error ?? 'No response.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto">
      <div>
        <h2 className="font-mono text-sm font-semibold tracking-wider text-cyan-300">
          CODING ASSISTANT WORKSPACE
        </h2>
        <p className="text-xs text-zinc-400">
          Generate, debug, explain, and test Python, TypeScript, JS, HTML, CSS, C, C++, and SQL
        </p>
      </div>

      <form onSubmit={run} className="space-y-2 rounded-xl border border-zinc-800 bg-black/50 p-3">
        <div className="flex flex-wrap gap-2">
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as typeof mode)}
            className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200"
          >
            <option value="generate">Generate Code</option>
            <option value="debug">Debug Error</option>
            <option value="explain">Explain Code</option>
            <option value="refactor">Refactor</option>
            <option value="tests">Write Tests</option>
            <option value="readme">Generate README</option>
          </select>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200"
          >
            {['Python', 'TypeScript', 'JavaScript', 'HTML', 'CSS', 'C', 'C++', 'SQL'].map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
        </div>

        <input
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Describe what to build, debug, or explain..."
          className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
        />

        <textarea
          rows={4}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Optional: paste existing code or error stack trace..."
          className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-xs text-emerald-200 outline-none focus:border-cyan-400"
        />

        <button
          type="submit"
          disabled={loading}
          className="flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/20 px-4 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/30"
        >
          <Code2 className="h-3.5 w-3.5" />
          {loading ? 'Processing...' : 'Run CodingAgent'}
        </button>
      </form>

      {output && (
        <pre className="whitespace-pre-wrap rounded-xl border border-cyan-500/20 bg-zinc-950 p-3.5 font-mono text-xs text-zinc-200">
          {output}
        </pre>
      )}
    </div>
  );
}

export function StudyPanel() {
  const aiProvider = useNovaStore((s) => s.aiProvider);
  const [mode, setMode] = useState<'explain' | 'notes' | 'mcq' | 'interview' | 'revision_plan'>('explain');
  const [level, setLevel] = useState<'Beginner' | 'Intermediate' | 'Advanced'>('Intermediate');
  const [topic, setTopic] = useState('');
  const [output, setOutput] = useState('');
  const [loading, setLoading] = useState(false);

  const run = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim()) return;
    setLoading(true);
    try {
      const res = await fetch('/api/study', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, level, topic, provider: aiProvider }),
      });
      const data = (await res.json()) as { output?: string; error?: string };
      setOutput(data.output ?? data.error ?? 'No response.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto">
      <div>
        <h2 className="font-mono text-sm font-semibold tracking-wider text-cyan-300">
          STUDY &amp; LEARNING COMPANION
        </h2>
        <p className="text-xs text-zinc-400">
          Master complex topics, generate MCQs, interview prep, and revision plans
        </p>
      </div>

      <form onSubmit={run} className="space-y-2 rounded-xl border border-zinc-800 bg-black/50 p-3">
        <div className="flex flex-wrap gap-2">
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as typeof mode)}
            className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200"
          >
            <option value="explain">Explain Topic</option>
            <option value="notes">Structured Notes</option>
            <option value="mcq">Generate MCQs Quiz</option>
            <option value="interview">Interview Questions</option>
            <option value="revision_plan">Revision Plan</option>
          </select>

          <select
            value={level}
            onChange={(e) => setLevel(e.target.value as typeof level)}
            className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200"
          >
            <option value="Beginner">Beginner</option>
            <option value="Intermediate">Intermediate</option>
            <option value="Advanced">Advanced</option>
          </select>
        </div>

        <textarea
          rows={3}
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder="Enter topic, syllabus, or assignment prompt..."
          className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
        />

        <button
          type="submit"
          disabled={loading}
          className="flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/20 px-4 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30"
        >
          <BookOpen className="h-3.5 w-3.5" />
          <Sparkles className="h-3 w-3" />
          {loading ? 'Preparing Material...' : 'Generate Study Material'}
        </button>
      </form>

      {output && (
        <div className="whitespace-pre-wrap rounded-xl border border-cyan-500/20 bg-zinc-950 p-4 text-xs leading-relaxed text-zinc-200">
          {output}
        </div>
      )}
    </div>
  );
}
