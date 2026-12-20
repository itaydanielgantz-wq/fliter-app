import { useState, type FormEvent } from "react";

const DEFAULT_MESSAGE = "יש למלא את השדה הזה.";

type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

/**
 * The first `required` field of a form that is still empty, with its Hebrew message (`data-required-message`).
 * Forms that use it set `noValidate`, so the browser's own bubble (in the browser's language) never shows.
 */
export function firstMissingRequired(form: HTMLFormElement): { field: Field; message: string } | null {
  for (const el of Array.from(form.elements)) {
    if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement)) continue;
    if (!el.required || el.disabled) continue;
    const empty =
      el instanceof HTMLInputElement && el.type === "radio"
        ? !form.querySelector(`input[type="radio"][name="${CSS.escape(el.name)}"]:checked`)
        : el instanceof HTMLInputElement && el.type === "checkbox"
          ? !el.checked
          : el.value.trim() === "";
    if (empty) return { field: el, message: el.dataset.requiredMessage ?? DEFAULT_MESSAGE };
  }
  return null;
}

/**
 * Hebrew required-field check for a form with `noValidate`: pass `onSubmit` to the form (it also works next to a
 * form `action`: preventDefault stops the action) and show `message` in a `.field-error` with role="alert".
 */
export function useRequiredCheck() {
  const [message, setMessage] = useState<string | null>(null);
  function onSubmit(e: FormEvent<HTMLFormElement>) {
    const missing = firstMissingRequired(e.currentTarget);
    if (missing) {
      e.preventDefault();
      missing.field.focus();
      setMessage(missing.message);
    } else {
      setMessage(null);
    }
  }
  return { message, onSubmit };
}
