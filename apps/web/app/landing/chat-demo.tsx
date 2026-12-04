"use client";

import { ArrowUp, Bot, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useSamplePlayback } from "../widget/use-sample-playback";

const questions = [
  {
    prompt: "Black shirt in XL?",
    words: /shirt|stock|xl|size|price|cost|availab/i,
    reply:
      "The sample catalogue has a black Oxford shirt in XL for ₹1,499. Would you like the material and sizing details?",
    source: "Sample product catalogue",
  },
  {
    prompt: "What’s your return policy?",
    words: /return|exchange|refund/i,
    reply:
      "In this sample store, unworn items with tags can be returned within 14 days of delivery. Keep your order reference handy.",
    source: "Sample returns policy",
  },
  {
    prompt: "Can I talk to someone?",
    words: /person|human|support|staff|someone|team/i,
    reply:
      "In a connected workspace, I’d offer to hand this conversation to the store team. This preview hasn’t contacted anyone.",
    source: null,
  },
];

const greeting =
  "Hi! I’m the sample store assistant. Ask me about a product or store policy.";

function answer(message: string) {
  return (
    questions.find(({ words }) => words.test(message)) ?? {
      reply:
        "I don’t have that information in the sample knowledge. A connected workspace could offer a handoff to the store team.",
      source: null,
    }
  );
}

export function ChatDemo() {
  const { preview, playing, step, stop } = useSamplePlayback(
    questions.length * 2,
  );
  const [input, setInput] = useState("");
  const [turns, setTurns] = useState<
    Array<{
      id: number;
      question: string;
      reply: string;
      source: string | null;
    }>
  >([]);
  const sequence = useRef(0);
  const transcript = useRef<HTMLDivElement>(null);
  const sampleTurns = questions
    .slice(0, Math.max(0, Math.ceil(step / 2)))
    .map(({ prompt, reply, source }, index) => ({
      id: -index - 1,
      question: prompt,
      reply: index * 2 + 1 < step ? reply : null,
      source,
    }));

  useEffect(() => {
    if (transcript.current)
      transcript.current.scrollTop = transcript.current.scrollHeight;
  }, [turns, step, playing]);

  function send(question: string) {
    const text = question.trim().slice(0, 240);
    if (!text) return;
    stop();
    const { reply, source } = answer(text);
    const id = sequence.current++;
    setTurns((previous) => [
      ...previous.slice(-7),
      { id, question: text, reply, source },
    ]);
    setInput("");
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    send(input);
  }

  return (
    <div
      ref={preview}
      className="op-chat"
      data-opening={playing && step >= 0}
      data-waiting={playing && step < 0}
      onFocusCapture={stop}
    >
      <div className="op-chat-head">
        <span className="op-chat-icon">
          <Bot size={20} />
        </span>
        <div>
          <strong>Store assistant</strong>
          <small>Scripted demo</small>
        </div>
        <button
          type="button"
          className="op-icon-button"
          aria-label="Reset sample conversation"
          title="Reset conversation"
          onClick={() => {
            stop();
            setTurns([]);
            setInput("");
          }}
        >
          <RotateCcw size={17} />
        </button>
      </div>
      <div
        className="op-chat-log"
        ref={transcript}
        role="log"
        aria-live={playing ? "off" : "polite"}
        aria-label="Sample conversation"
        tabIndex={0}
      >
        <p className="op-chat-message">{greeting}</p>
        {(playing ? sampleTurns : turns).map((turn) => (
          <div className="op-chat-turn" key={turn.id}>
            <p className="op-chat-message op-chat-user">
              <span className="op-sr-only">You: </span>
              {turn.question}
            </p>
            {turn.reply ? (
              <div className="op-chat-message">
                <span className="op-sr-only">Assistant: </span>
                {turn.reply}
                {turn.source && <small>{turn.source}</small>}
              </div>
            ) : (
              <p className="op-chat-typing">Preparing a reply…</p>
            )}
          </div>
        ))}
      </div>
      <div className="op-chat-prompts" aria-label="Sample prompts">
        {questions.map(({ prompt }) => (
          <button type="button" key={prompt} onClick={() => send(prompt)}>
            {prompt}
          </button>
        ))}
      </div>
      <form className="op-chat-form" onSubmit={submit}>
        <label className="op-sr-only" htmlFor="op-chat-input">
          Ask the sample assistant
        </label>
        <input
          id="op-chat-input"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          maxLength={240}
          placeholder="Ask a sample question…"
          required
        />
        <button
          type="submit"
          className="op-icon-button primary"
          aria-label="Send sample message"
          disabled={!input.trim()}
        >
          <ArrowUp size={20} />
        </button>
      </form>
    </div>
  );
}
