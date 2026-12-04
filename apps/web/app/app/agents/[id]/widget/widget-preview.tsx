"use client";

import { useId, useState } from "react";
import { widgetLauncherStyle } from "../../../../widget/appearance";
import { useSamplePlayback } from "../../../../widget/use-sample-playback";
import {
  WidgetChat,
  type WidgetDemo,
} from "../../../../widget/[public_id]/widget-chat";
import "../../../../widget/[public_id]/widget.css";
import "./widget-preview.css";

const sampleTurns = [
  { kind: "customer", body: "Can you help me choose a service?" },
  {
    kind: "agent",
    body: "Of course. Tell me what you need help with, and I can point you toward a service that fits.",
  },
  {
    kind: "customer",
    body: "I need help planning a project. Where do I start?",
  },
  {
    kind: "agent",
    body: "Start with what you want to achieve and when you need it. That can help the team suggest the best next step.",
  },
  { kind: "customer", body: "Can someone follow up with me?" },
  {
    kind: "agent",
    body: "Yes. You can share your email if you’d like the team to get in touch.",
  },
] as const;

export function WidgetPreview({
  demo,
  website,
}: {
  demo: WidgetDemo;
  website: string | null;
}) {
  const [manualOpen, setManualOpen] = useState<boolean | null>(null);
  const { preview, playing, step, stop } = useSamplePlayback(
    sampleTurns.length,
  );
  const chatId = useId();
  const open = manualOpen ?? step >= 0;

  function takeOver(nextOpen: boolean) {
    setManualOpen(nextOpen);
    stop();
  }

  return (
    <section
      aria-labelledby="website-preview-title"
      className="op-widget-preview"
    >
      <h2 id="website-preview-title">See it on a website</h2>
      <p>
        Watch the sample conversation or type your own message to take over.
        This demo stays on this page.
      </p>
      <div className="op-widget-browser">
        <div className="op-widget-address">
          {website ?? "Example business website"}
        </div>
        <div ref={preview} className="op-widget-stage">
          <div className="op-widget-page-placeholder" aria-hidden="true">
            <div />
            <div />
            <div />
          </div>
          <div className="op-widget-launcher-demo">
            <div
              id={chatId}
              className="op-widget-chat-preview"
              data-autoplay={playing}
              hidden={!open}
            >
              <WidgetChat
                demo={demo}
                playback={{
                  turns: sampleTurns,
                  visibleCount: Math.max(0, step),
                  playing,
                }}
                onDemoInteraction={() => takeOver(true)}
              />
            </div>
            <button
              type="button"
              style={widgetLauncherStyle}
              aria-controls={chatId}
              aria-expanded={open}
              onClick={() => takeOver(!open)}
            >
              {open ? "Close chat" : demo.agent_name}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
