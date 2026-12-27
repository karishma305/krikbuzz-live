import { type FormEvent, useState } from 'react';
import { ArrowRight } from 'lucide-react';

interface AskMatchPanelProps {
  matchId: string;
}

interface QAItem {
  id: string;
  question: string;
  answer: string;
}

const QUICK_QUESTIONS = [
  'What is the current score and run rate?',
  'Who is the top scorer right now?',
  'How many fours and sixes have been hit?',
  'What is the weather tomorrow?',
];

export function AskMatchPanel({ matchId }: AskMatchPanelProps) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<QAItem[]>([]);

  const submitQuestion = async (rawQuestion: string) => {
    const clean = rawQuestion.trim();
    if (!clean) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/matches/${encodeURIComponent(matchId)}/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: clean }),
      });
      const data = (await res.json()) as { answer?: string; error?: string };
      if (!res.ok || !data.answer) {
        setError(data.error || 'Could not retrieve an answer.');
        return;
      }
      setHistory((prev) => [
        { id: `${Date.now()}`, question: clean, answer: data.answer! },
        ...prev.slice(0, 7),
      ]);
      setQuestion('');
    } catch {
      setError('Unable to reach the server right now.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitQuestion(question);
  };

  return (
    <section
      aria-label="Ask the match"
      className="rounded-2xl bg-white border border-[#E2E8E4] p-5"
    >
      <h2 className="text-base font-semibold text-[#0F1B16]">Ask the Match</h2>
      <p className="mt-1 text-xs text-[#4E6158]">
        Answers strictly from stored ball and scorecard data. Refuses unsupported questions.
      </p>

      <form onSubmit={handleSubmit} className="mt-4 flex items-center gap-2">
        <label htmlFor="ask-match-input" className="sr-only">
          Ask a factual question about the match
        </label>
        <input
          id="ask-match-input"
          type="text"
          maxLength={300}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about score, extras, batters…"
          className="flex-1 min-h-[44px] rounded-lg border border-[#D4DDD8] bg-white px-3.5 text-sm text-[#0F1B16] placeholder:text-[#7B8C84] focus:border-[#0B6B46] focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading}
          aria-label="Ask question"
          className="min-h-[44px] min-w-[44px] px-4 rounded-lg bg-[#0D2119] text-white inline-flex items-center justify-center hover:bg-[#1a3a2d] disabled:opacity-60 transition-colors shrink-0"
        >
          <ArrowRight className="w-4 h-4" />
        </button>
      </form>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {QUICK_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            disabled={loading}
            onClick={() => void submitQuestion(q)}
            className="text-left text-xs px-2.5 py-1.5 rounded-md border border-[#E2E8E4] bg-[#F9FBFA] text-[#354A41] hover:border-[#0B6B46] hover:text-[#0B6B46] transition-colors"
          >
            {q}
          </button>
        ))}
      </div>

      {error && (
        <p role="alert" className="mt-3 text-xs text-[#9B1C22]">
          {error}
        </p>
      )}

      {loading && (
        <p className="mt-4 text-xs text-[#4E6158]">Checking stored match records…</p>
      )}

      {history.length > 0 && (
        <div className="mt-4 pt-4 border-t border-[#EDF1EE] space-y-3.5">
          {history.map((item) => (
            <div key={item.id} className="text-sm">
              <p className="font-medium text-[#0F1B16]">{item.question}</p>
              <p className="mt-1 text-[#354A41] leading-relaxed">{item.answer}</p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
