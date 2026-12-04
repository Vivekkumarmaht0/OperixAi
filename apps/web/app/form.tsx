"use client";

import { useRouter } from "next/navigation";
import {
  useActionState,
  startTransition,
  useRef,
  useEffect,
  type ReactNode,
} from "react";
import type { Result } from "./actions";

export function ActionForm({
  action,
  children,
  submit,
  secondary,
  afterSuccess,
  pendingLabel = "Saving…",
}: {
  action: (previous: Result, form: FormData) => Promise<Result>;
  children?: ReactNode;
  submit: string;
  secondary?: boolean;
  afterSuccess?: "refresh" | "reload";
  pendingLabel?: string;
}) {
  const submitted = useRef<HTMLFormElement>(null);
  const [result, dispatch, pending] = useActionState(
    async (previous: Result, data: FormData) => {
      const outcome = await action(previous, data);
      if (!outcome.error) submitted.current?.reset();
      return outcome;
    },
    {},
  );
  const router = useRouter();

  useEffect(() => {
    // Acknowledge the action before fetching a fresh workspace view.
    if (!result.notice) return;
    if (afterSuccess === "refresh") router.refresh();
    if (afterSuccess === "reload") window.location.reload();
  }, [afterSuccess, result, router]);

  return (
    <form
      ref={submitted}
      action={dispatch}
      aria-busy={pending}
      onSubmit={(event) => {
        event.preventDefault();
        if (pending) return;
        const data = new FormData(event.currentTarget);
        startTransition(() => dispatch(data));
      }}
    >
      {children}
      <button
        className={secondary ? "quiet" : "primary"}
        type="submit"
        disabled={pending}
      >
        {pending ? pendingLabel : submit}
      </button>
      {result.error && (
        <p role="alert" className="feedback">
          {result.error}
        </p>
      )}
      {result.notice && <p role="status">{result.notice}</p>}
      {result.invite && (
        <label>
          Invitation code
          <textarea readOnly value={result.invite} rows={3} />
        </label>
      )}
    </form>
  );
}
