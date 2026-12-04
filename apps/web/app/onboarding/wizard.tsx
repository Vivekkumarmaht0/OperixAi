"use client";

import { useState } from "react";
import Link from "next/link";
import type {
  BusinessProfile,
  SaveBusinessProfile,
} from "../../../../packages/contracts/client";
import { checkoutPath } from "../routes";

const steps = ["Business", "Offerings", "Customers", "Operations"] as const;
type Field = Exclude<
  Extract<keyof SaveBusinessProfile, string>,
  "revision" | "step" | "complete"
>;

const fields: {
  key: Field;
  label: string;
  type?: string;
  multiline?: boolean;
  hint?: string;
}[][] = [
  [
    { key: "business_name", label: "Business name" },
    {
      key: "website_url",
      label: "Website URL",
      type: "url",
      hint: "https://example.com",
    },
    {
      key: "industry",
      label: "Industry",
      hint: "Describe your industry in your own words",
    },
    {
      key: "description",
      label: "What does your business do?",
      multiline: true,
    },
  ],
  [
    {
      key: "products_services",
      label: "Products or services",
      multiline: true,
    },
    { key: "business_email", label: "Business email", type: "email" },
    { key: "business_phone", label: "Business phone", type: "tel" },
    { key: "business_location", label: "Business location" },
  ],
  [
    {
      key: "target_customers",
      label: "Who are your customers?",
      multiline: true,
    },
    { key: "business_goals", label: "Business goals", multiline: true },
  ],
  [
    { key: "preferred_language", label: "Preferred language" },
    {
      key: "working_hours",
      label: "Working hours",
      hint: "Include your timezone",
    },
  ],
];

export function OnboardingWizard({
  initial,
  plan,
  mode = "onboarding",
}: {
  initial: BusinessProfile;
  plan?: string;
  mode?: "onboarding" | "edit";
}) {
  const [profile, setProfile] = useState(initial);
  const [step, setStep] = useState(Math.max(1, Math.min(4, initial.step)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function update(key: Field, value: string) {
    setProfile((current) => ({ ...current, [key]: value }));
  }

  async function save(complete: boolean) {
    if (!profile.business_name.trim()) {
      setError("Enter your business name to continue.");
      return;
    }
    setBusy(true);
    setError("");
    const nextStep = complete ? 4 : Math.min(step + 1, 4);
    const input: SaveBusinessProfile = {
      business_name: profile.business_name,
      website_url: profile.website_url || null,
      industry: profile.industry || null,
      description: profile.description || null,
      business_email: profile.business_email || null,
      business_phone: profile.business_phone || null,
      business_location: profile.business_location || null,
      products_services: profile.products_services || null,
      target_customers: profile.target_customers || null,
      business_goals: profile.business_goals || null,
      preferred_language: profile.preferred_language || null,
      working_hours: profile.working_hours || null,
      revision: profile.revision,
      step: nextStep,
      complete,
    };
    try {
      const response = await fetch("/api/business-profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspace: profile.workspace_id,
          profile: input,
        }),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error ?? "Could not save business details.");
      setProfile(result as BusinessProfile);
      if (complete)
        window.location.assign(
          mode === "edit"
            ? `/app/business?workspace=${encodeURIComponent(profile.workspace_id)}&saved=1`
            : plan
              ? checkoutPath(plan, profile.workspace_id)
              : "/pricing",
        );
      else setStep(nextStep);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not save business details.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="op-onboarding" aria-labelledby="onboarding-title">
      <div className="op-onboarding-intro">
        <span className="eyebrow">
          {mode === "edit" ? "Workspace profile" : "Set up your workspace"}
        </span>
        <h1 id="onboarding-title">
          {mode === "edit"
            ? "Your business details."
            : "Tell Operix about your business."}
        </h1>
        <p>
          {mode === "edit"
            ? "Keep these details current as your business changes."
            : "Start with the essentials. You can skip optional details and add them later."}
        </p>
      </div>
      <div className="op-onboarding-layout">
        <nav aria-label="Onboarding steps" className="op-onboarding-steps">
          {steps.map((label, index) => (
            <button
              key={label}
              type="button"
              className={step === index + 1 ? "active" : ""}
              aria-current={step === index + 1 ? "step" : undefined}
              onClick={() => setStep(index + 1)}
              disabled={busy}
            >
              <span>{String(index + 1).padStart(2, "0")}</span>
              {label}
            </button>
          ))}
        </nav>
        <form
          className="op-onboarding-form"
          onSubmit={(event) => {
            event.preventDefault();
            void save(step === 4);
          }}
        >
          <div className="op-onboarding-form-head">
            <span>Step {step} of 4</span>
            <h2>{steps[step - 1]}</h2>
          </div>
          <div className="op-onboarding-fields">
            {fields[step - 1].map(({ key, label, type, multiline, hint }) => (
              <label key={key}>
                <span>
                  {label}
                  {key === "business_name" && " *"}
                </span>
                {multiline ? (
                  <textarea
                    rows={4}
                    value={profile[key] ?? ""}
                    onChange={(event) => update(key, event.target.value)}
                    maxLength={key === "products_services" ? 5000 : 3000}
                  />
                ) : (
                  <input
                    type={type ?? "text"}
                    value={profile[key] ?? ""}
                    onChange={(event) => update(key, event.target.value)}
                    required={key === "business_name"}
                    maxLength={key === "business_name" ? 100 : 300}
                    placeholder={hint}
                  />
                )}
              </label>
            ))}
          </div>
          {error && (
            <p role="alert" className="op-onboarding-error">
              {error}
            </p>
          )}
          <div className="op-onboarding-actions">
            {step > 1 && (
              <button
                type="button"
                className="site-button quiet"
                disabled={busy}
                onClick={() => setStep(step - 1)}
              >
                Back
              </button>
            )}
            <button className="site-button primary" disabled={busy}>
              {busy
                ? "Saving…"
                : step === 4
                  ? mode === "edit"
                    ? "Save profile"
                    : "Finish and choose a plan"
                  : "Save and continue"}
            </button>
            {step !== 4 && step !== 1 && (
              <button
                type="button"
                className="op-onboarding-skip"
                disabled={busy}
                onClick={() => void save(false)}
              >
                Skip this step
              </button>
            )}
          </div>
          <p className="op-onboarding-note">
            Your details are saved to your workspace.{" "}
            <Link href="/app/settings">Account settings</Link>
          </p>
        </form>
      </div>
    </section>
  );
}
