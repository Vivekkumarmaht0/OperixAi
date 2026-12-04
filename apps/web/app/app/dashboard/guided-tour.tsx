"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, X } from "lucide-react";
import type { DashboardSetup } from "./page";

type Step = {
  title: string;
  instruction: string;
  href: string;
  action: string;
  done: boolean | null;
};

export function tourSteps(setup: DashboardSetup, workspace: string): Step[] {
  const at = (service: string) => `/app/${service}?workspace=${workspace}`;
  return [
    {
      title: "Describe your business",
      instruction:
        "Add your business name, website, offerings and contact details. You can return to the profile whenever these change.",
      href: at("business"),
      action: "Open business profile",
      done: setup.profile,
    },
    {
      title: "Bring in business knowledge",
      instruction:
        "Scan your public website, upload a document, or add FAQs and services. Review the extracted text and approve only sources the customer agent may use.",
      href: `${at("agents")}&step=knowledge`,
      action: "Add business knowledge",
      done:
        setup.sources === null || setup.approvedSources === null
          ? null
          : setup.sources > 0 && setup.approvedSources > 0,
    },
    {
      title: "Create your custom agent",
      instruction:
        "In Agent Studio, create an agent, choose its name and language, then set its greeting, behavior and fallback answer. Save the draft before testing.",
      href: `${at("agents")}&step=setup`,
      action: "Open Agent Studio",
      done: setup.agents === null ? null : setup.agents > 0,
    },
    {
      title: "Ask real business questions",
      instruction:
        "Use the Agent Studio playground to ask about your approved business information. Review its answer and source references; tests do not contact customers.",
      href: `${at("agents")}&step=playground`,
      action: "Test your agent",
      done: setup.testedAgents === null ? null : setup.testedAgents > 0,
    },
    {
      title: "Publish a version",
      instruction:
        "When its answers look right, publish the agent. Future draft changes will not affect customers until you publish a new version.",
      href: `${at("agents")}&step=playground`,
      action: "Publish in Agent Studio",
      done: setup.publishedAgents === null ? null : setup.publishedAgents > 0,
    },
    {
      title: "Install it on your website",
      instruction:
        "Open Install website widget from the published agent, enable it for your HTTPS site, and paste the generated script. Consented visitor details appear in Website leads.",
      href: setup.widgetAgent
        ? `/app/agents/${setup.widgetAgent}/widget?workspace=${workspace}`
        : at("agents"),
      action: setup.widgetAgent
        ? "Open installation guide"
        : "Go to Agent Studio",
      done: setup.widgetAgent === null ? false : true,
    },
  ];
}

export function GuidedTour({
  setup,
  workspace,
}: {
  setup: DashboardSetup;
  workspace: string;
}) {
  const [step, setStep] = useState<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const storageKey = `operix:guided-tour:${workspace}`;
  const steps = tourSteps(setup, workspace);
  const completed = steps.filter((item) => item.done).length;

  useEffect(() => {
    if (completed === steps.length) return;
    let initial = 0;
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved === "done") return;
      const index = Number(saved ?? "0");
      initial =
        Number.isInteger(index) && index >= 0 && index < steps.length
          ? index
          : 0;
    } catch {
      initial = 0;
    }
    const timer = window.setTimeout(() => setStep(initial), 0);
    return () => window.clearTimeout(timer);
  }, [storageKey, steps.length, completed]);

  useEffect(() => {
    if (step !== null && !dialog.current?.open) dialog.current?.showModal();
    if (step === null && dialog.current?.open) dialog.current.close();
  }, [step]);

  function finish() {
    try {
      window.localStorage.setItem(storageKey, "done");
    } catch {
      /* Browsers may block storage. */
    }
    setStep(null);
  }

  function advance(index: number) {
    if (index >= steps.length) {
      finish();
      return;
    }
    try {
      window.localStorage.setItem(storageKey, String(index));
    } catch {
      /* Tour can still run. */
    }
    setStep(index);
  }

  const current = step === null ? null : steps[step];
  return (
    <>
      <button type="button" className="db-tour-open" onClick={() => setStep(0)}>
        Take the guided tour <ArrowRight size={15} />
      </button>
      <p className="db-tour-progress">
        {completed} of {steps.length} setup steps completed
      </p>
      <details className="db-checklist">
        <summary>View setup checklist</summary>
        <ol>
          {steps.map((item) => (
            <li key={item.title}>
              <Link href={item.href}>{item.title}</Link>
              <small>
                {item.done === null
                  ? "Unavailable"
                  : item.done
                    ? "Complete"
                    : "To do"}
              </small>
            </li>
          ))}
        </ol>
      </details>
      <dialog
        ref={dialog}
        className="db-tour-dialog"
        aria-labelledby="db-tour-title"
        onCancel={(event) => {
          event.preventDefault();
          finish();
        }}
      >
        {current && (
          <div className="db-tour-content">
            <div className="db-tour-top">
              <span>
                GET STARTED · STEP {step! + 1} OF {steps.length}
              </span>
              <button
                type="button"
                aria-label="Close guided tour"
                onClick={finish}
              >
                <X size={18} />
              </button>
            </div>
            <div className="db-tour-track" aria-hidden="true">
              {steps.map((item, index) => (
                <span
                  key={item.title}
                  className={
                    index === step ? "current" : item.done ? "done" : ""
                  }
                />
              ))}
            </div>
            <h2 id="db-tour-title">{current.title}</h2>
            <p>{current.instruction}</p>
            <p className="db-tour-state">
              {current.done === null ? (
                "Progress unavailable"
              ) : current.done ? (
                <>
                  <Check size={15} /> Already completed
                </>
              ) : (
                "Ready when you are"
              )}
            </p>
            <div className="db-tour-actions">
              <button type="button" className="db-tour-quiet" onClick={finish}>
                Skip tour
              </button>
              {step! > 0 && (
                <button
                  type="button"
                  className="db-tour-quiet"
                  onClick={() => advance(step! - 1)}
                >
                  Back
                </button>
              )}
              <button
                type="button"
                className="db-tour-quiet"
                onClick={() => advance(step! + 1)}
              >
                {step === steps.length - 1 ? "Finish" : "Next"}
              </button>
              <Link
                className="db-primary"
                href={current.href}
                onClick={() => {
                  try {
                    window.localStorage.setItem(
                      storageKey,
                      String(Math.min(step! + 1, steps.length - 1)),
                    );
                  } catch {
                    /* Tour can still run. */
                  }
                }}
              >
                {current.action} <ArrowRight size={15} />
              </Link>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
