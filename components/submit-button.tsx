"use client";

import { useFormStatus } from "react-dom";
import type { ButtonHTMLAttributes } from "react";

// A submit button that shows a spinner and locks itself while its form's
// action is running, so a slow save or delete is visibly working and a second
// click can't fire the action twice. The label stays in place (hidden) so the
// button doesn't change size.
export function SubmitButton({ children, className = "", disabled, ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  const { pending } = useFormStatus();
  return (
    <button
      {...rest}
      type="submit"
      disabled={disabled || pending}
      aria-busy={pending}
      className={`relative ${className} ${pending ? "cursor-wait" : ""}`}
    >
      <span className={pending ? "invisible" : undefined}>{children}</span>
      {pending && (
        <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center">
          <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
        </span>
      )}
    </button>
  );
}
