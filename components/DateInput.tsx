"use client";

import { useRef, useState } from "react";
import { dayText, readDay, typeDay } from "@/lib/dates";
import { Icon } from "./Icon";

/**
 * A date field that reads and shows dd/mm/yyyy in every browser. The native date field follows the browser's language
 * (an English Chrome shows mm/dd/yyyy), so the day is typed as text, and the native calendar opens from the button.
 * The form gets YYYY-MM-DD under `name`. Text that is not a day is sent as typed, so the server's check names it.
 */
export function DateInput({
  id,
  name,
  defaultValue = "",
  min,
  max,
  disabled,
  requiredMessage,
  describedBy,
  invalid,
  onValueChange,
}: {
  id: string;
  name?: string;
  /** YYYY-MM-DD, or "". */
  defaultValue?: string;
  min?: string;
  max?: string;
  disabled?: boolean;
  /** Makes the field required, with this message when it is empty (lib/forms/required.ts). */
  requiredMessage?: string;
  describedBy?: string;
  invalid?: boolean;
  onValueChange?: (value: string) => void;
}) {
  const [text, setText] = useState(() => (readDay(defaultValue) ? dayText(defaultValue) : defaultValue));
  const picker = useRef<HTMLInputElement>(null);
  const day = readDay(text);

  function change(next: string) {
    setText(next);
    onValueChange?.(readDay(next) ?? next);
  }

  return (
    <span className="date-input">
      <input
        id={id}
        className="input ltr"
        inputMode="numeric"
        autoComplete="off"
        placeholder="יום/חודש/שנה"
        maxLength={10}
        value={text}
        disabled={disabled}
        required={requiredMessage !== undefined}
        data-required-message={requiredMessage}
        aria-describedby={describedBy}
        aria-invalid={invalid || day === null || undefined}
        onChange={(e) => change(typeDay(text, e.target.value))}
        onBlur={() => {
          if (day) setText(dayText(day));
        }}
      />
      <button
        type="button"
        className="date-input-open"
        aria-label="פתיחת לוח שנה"
        aria-controls={id}
        disabled={disabled}
        onClick={() => picker.current?.showPicker()}
      >
        <Icon name="calendar" />
      </button>
      <input
        ref={picker}
        type="date"
        className="date-input-native"
        tabIndex={-1}
        aria-hidden="true"
        value={day ?? ""}
        min={min}
        max={max}
        onChange={(e) => change(dayText(e.target.value))}
      />
      {name ? <input type="hidden" name={name} value={day ?? text} /> : null}
    </span>
  );
}
