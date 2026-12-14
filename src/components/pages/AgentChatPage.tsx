import { useEffect, useRef, useState } from 'react';
import Markdown from 'react-markdown';
import { useAuth } from '../../context/AuthContext';
import { getUserProfile, listUserCvs } from '../../lib/collections';
import { authedFetch } from '../../lib/api';

interface Msg {
  from: 'you' | 'agent';
  text: string;
  note?: string;
}

const NAMES: Record<string, string> = {
  job_agent: 'Job Agent',
  scam_agent: 'Scam Agent',
  interview_agent: 'Interview Agent',
};

export function AgentChatPage() {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [status, setStatus] = useState('');
  const { user } = useAuth();
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    authedFetch('/api/agent/history')
      .then((r) => (r.ok ? r.json() : []))
      .then((old: Msg[]) => setMessages((now) => (now.length ? now : old)))
      .catch(() => {});
  }, []);

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [messages, status]);

  // A compact summary of saved data; no name, email or phone
  async function loadProfile(): Promise<string> {
    if (!user) return '';
    try {
      const [p, cvs] = await Promise.all([getUserProfile(user.uid), listUserCvs(user.uid)]);
      const cv = cvs.find((c) => c.status === 'active') ?? cvs[0];
      return JSON.stringify({
        targetRoles: p?.targetRoles,
        city: p?.city,
        level: p?.experienceLevel,
        language: p?.preferredLanguage,
        skills: cv?.parsed?.skills?.slice(0, 25),
        projects: cv?.parsed?.projects?.slice(0, 3).map((x) => x.name),
      });
    } catch {
      return '';
    }
  }

  async function clear() {
    const res = await authedFetch('/api/agent/history', { method: 'DELETE' }).catch(() => null);
    if (res?.ok) setMessages([]);
  }

  async function send(preset?: string) {
    const message = (preset ?? input).trim();
    if (!message || status) return;
    setInput('');
    setMessages((m) => [...m, { from: 'you', text: message }]);
    setStatus('Supervisor is routing…');
    let agent = '';
    let reply = '';
    const tools: string[] = [];
    try {
      const res = await authedFetch('/api/agent/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, profile: await loadProfile() }),
      });
      if (!res.ok || !res.body) throw new Error('unavailable');
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';
        for (const line of events) {
          if (!line.startsWith('data: ')) continue;
          const e = JSON.parse(line.slice(6));
          if (e.agent) {
            agent = NAMES[e.agent] ?? e.agent;
            setStatus(`${agent} is working…`);
          }
          if (e.tool) tools.push(e.tool);
          reply = e.reply ?? e.error ?? reply;
        }
      }
    } catch {
      reply = 'The agent is unavailable right now. Please try again.';
    }
    const note = agent ? `${agent} · Tools: ${tools.join(', ') || 'none'}` : undefined;
    setMessages((m) => [...m, { from: 'agent', text: reply || 'No reply.', note }]);
    setStatus('');
  }

  return (
    <div className="max-w-3xl mx-auto w-full flex flex-col gap-4 min-h-[70vh]">
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Chat with agent</h1>
        {messages.length > 0 && (
          <button type="button" className="text-sm underline disabled:opacity-50" onClick={clear} disabled={!!status}>
            Clear chat
          </button>
        )}
      </header>
      <div className="flex-1 flex flex-col gap-3" aria-live="polite">
        {messages.length === 0 && (
          <div className="m-auto flex flex-col items-center gap-3 text-center">
            <p>I use your saved target role and CV, so you don’t have to repeat them.</p>
            {['Suggest me a job based on my target role', 'Interview me for my target role', 'How do I spot a job scam?'].map((q) => (
              <button key={q} type="button" className="rounded-full border border-current/20 px-4 py-2 text-sm" onClick={() => send(q)}>
                {q}
              </button>
            ))}
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`max-w-[85%] rounded-2xl px-4 py-3 break-words ${m.from === 'you' ? 'self-end bg-current/10' : 'self-start border border-current/15'}`} dir="auto">
            {m.note && <p className="text-xs opacity-70 mb-1">{m.note}</p>}
            {m.from === 'you' ? (
              <p className="whitespace-pre-wrap">{m.text}</p>
            ) : (
              <div className="space-y-2 [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-5 [&_ol]:pl-5 [&_a]:underline [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold [&_pre]:overflow-x-auto">
                <Markdown>{m.text}</Markdown>
              </div>
            )}
          </div>
        ))}
        {status && <p className="text-sm opacity-70 animate-pulse">{status}</p>}
        <div ref={end} />
      </div>
      <div className="flex gap-2">
        <input
          className="flex-1 min-w-0 rounded-full border border-current/20 bg-transparent px-5 py-3"
          value={input}
          maxLength={8000}
          aria-label="Message"
          placeholder="Ask about jobs, scams or interviews"
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && send()}
        />
        <button type="button" className="rounded-full border border-current/30 px-5 font-medium disabled:opacity-50" onClick={() => send()} disabled={!!status}>
          Send
        </button>
      </div>
    </div>
  );
}
