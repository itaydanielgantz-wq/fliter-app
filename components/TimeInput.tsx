"use client";

import { useState } from "react";
import { readTime, typeTime } from "@/lib/dates";

/**
 * An hour field on a 24 hour clock in every browser: the native one shows AM and PM in an English Chrome.
 * The form gets HH:mm under `name`. Text that is not an hour is sent as typed, so the server's check names it.
 */
export function TimeInput({
  id,
  name,
  defaultValue = "",
  requiredMessage,
  onValueChange,
}: {
  id: string;
  name?: string;
  /** HH:mm, or "". */
  defaultValue?: string;
  /** Makes the field required, with this message when it is empty (lib/forms/required.ts). */
  requiredMessage?: string;
  onValueChange?: (value: string) => void;
}) {
  const [text, setText] = useState(defaultValue);
  const time = readTime(text);

  function change(next: string) {
    setText(next);
    onValueChange?.(readTime(next) ?? next);
  }

  return (
    <>
      <input
        id={id}
        className="input ltr time-input"
        inputMode="numeric"
        autoComplete="off"
        placeholder="14:30"
        maxLength={5}
        value={text}
        required={requiredMessage !== undefined}
        data-required-message={requiredMessage}
        aria-invalid={time === null || undefined}
        onChange={(e) => change(typeTime(text, e.target.value))}
        onBlur={() => {
          if (time) setText(time);
        }}
      />
      {name ? <input type="hidden" name={name} value={time ?? text} /> : null}
    </>
  );
}
