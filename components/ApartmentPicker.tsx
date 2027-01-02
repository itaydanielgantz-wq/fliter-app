"use client";

import { Fragment, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { searchApartments, type ApartmentOption } from "@/lib/properties/apartment-options";
import { Icon } from "./Icon";
import { useRecentSearches } from "./RecentSearches";

/** `note`: a few words after the label, e.g. why it can't be picked. */
export type PickerApartment = ApartmentOption & { note?: string; disabled?: boolean };

type Props = {
  id: string;
  apartments: PickerApartment[];
  /** Sent with the form under this name (the apartment's id). */
  name?: string;
  /** The chosen id, "" for none. With `onChange` the parent holds it; without, `defaultValue` starts it. */
  value?: string;
  defaultValue?: string;
  onChange?: (id: string) => void;
  /** A choice above the apartments that is not one of them: "כל הדירות" (value ""), "דירה חדשה…". */
  first?: { value: string; label: string };
  required?: boolean;
  disabled?: boolean;
  "data-required-message"?: string;
  "aria-label"?: string;
  "aria-invalid"?: true;
  "aria-describedby"?: string;
};

/**
 * The one way to choose an apartment: a field to type a street or a tenant's name in, over a list of the matches.
 * Before anything is typed, the user's last searches that fit an apartment are on top (RecentSearches); one searches again.
 * The field always shows what is chosen: leaving it without choosing puts the last choice back; emptying it clears it.
 */
export function ApartmentPicker({ id, apartments, name, value, defaultValue = "", onChange, first, disabled, ...rest }: Props) {
  const listId = `${useId()}-list`;
  const input = useRef<HTMLInputElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const [own, setOwn] = useState(defaultValue);
  const chosen = value ?? own;
  /** What is being typed; null when nothing is, and the field shows the choice. */
  const [query, setQuery] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const { read, add } = useRecentSearches();
  /** The last searches to offer, read when the list opens. */
  const [recent, setRecent] = useState<string[]>([]);

  const typed = query?.trim() ?? "";
  const matches = typed ? searchApartments(apartments, typed) : apartments;
  // "כל הדירות" and the like empty the field, so while searching they only stand in the way; a real choice stays.
  const top = first && (!typed || first.value !== "") ? first : null;
  const offered = typed ? [] : recent;
  const items = [
    ...offered.map((q) => ({ id: `recent:${q}`, recent: q, place: q, about: "", note: "", disabled: false })),
    ...(top ? [{ id: top.value, recent: "", place: top.label, about: "", note: "", disabled: false }] : []),
    ...matches.map((a) => ({ id: a.id, recent: "", place: a.place, about: a.about, note: a.note ?? "", disabled: a.disabled ?? false })),
  ];
  const chosenLabel = apartments.find((a) => a.id === chosen)?.label ?? (first && first.value !== "" && first.value === chosen ? first.label : "");
  const optionId = (i: number) => `${listId}-${i}`;

  // Near the bottom of the screen: bring the whole list into view.
  useEffect(() => {
    if (open) pop.current?.scrollIntoView({ block: "nearest" });
  }, [open]);
  useEffect(() => {
    if (open && active >= 0) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [open, active, listId]);

  function choose(next: string) {
    setOwn(next);
    if (next !== chosen) onChange?.(next);
  }
  function show() {
    if (open) return;
    const last = read().filter((q) => searchApartments(apartments, q).length > 0);
    setRecent(last);
    // The list scrolls to the active row: with searches on top it stays at the top, where they are.
    setActive(chosen && !last.length ? items.findIndex((o) => o.id === chosen) : -1);
    setOpen(true);
  }
  function close() {
    setOpen(false);
    setQuery(null);
    setActive(-1);
    setRecent([]);
  }
  /** A row was clicked or entered: a last search is typed again, an apartment is chosen. */
  function pick(item: (typeof items)[number]) {
    if (item.recent) return type(item.recent);
    if (typed) add(typed);
    choose(item.id);
    close();
  }
  function type(text: string) {
    setQuery(text);
    setOpen(true);
    if (!text.trim()) {
      setActive(-1);
      return choose("");
    }
    // Enter takes the first apartment that fits, never the choice above the list.
    const found = searchApartments(apartments, text);
    const firstFree = found.findIndex((a) => !a.disabled);
    setActive(firstFree < 0 ? -1 : firstFree + (first && first.value !== "" ? 1 : 0));
  }
  function move(step: 1 | -1) {
    let i = active;
    do i += step;
    while (items[i]?.disabled);
    if (items[i]) setActive(i);
  }
  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (open) move(e.key === "ArrowDown" ? 1 : -1);
      else show();
    } else if (e.key === "Enter" && open) {
      e.preventDefault();
      if (items[active]) pick(items[active]);
    } else if (e.key === "Escape" && open) {
      e.preventDefault(); // closes the list, not the sheet around it
      e.stopPropagation();
      close();
    }
  }

  return (
    <div className="picker">
      <Icon name="search" />
      <input
        ref={input}
        id={id}
        type="text"
        role="combobox"
        className="input"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="done"
        placeholder={first?.value === "" ? first.label : "רחוב או שם דייר"}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && active >= 0 ? optionId(active) : undefined}
        disabled={disabled}
        {...rest}
        value={query ?? chosenLabel}
        onChange={(e) => type(e.target.value)}
        onClick={(e) => {
          if (query === null) e.currentTarget.select(); // typing replaces the last choice
          show();
        }}
        onKeyDown={onKeyDown}
        onBlur={close}
      />
      <input type="hidden" name={name} value={chosen} disabled={disabled || !name} />
      <div ref={pop} className="picker-pop" hidden={!open} onMouseDown={(e) => e.preventDefault() /* keeps the field focused */}>
        <ul id={listId} role="listbox" aria-label="דירות" className="picker-list">
          {items.map((o, i) => (
            <Fragment key={o.id}>
              {offered.length > 0 && (i === 0 || i === offered.length) ? (
                <li role="presentation" className="new-menu-title">
                  {i === 0 ? "חיפושים אחרונים" : "דירות"}
                </li>
              ) : null}
              <li
                id={optionId(i)}
                role="option"
                data-value={o.recent ? undefined : o.id}
                className={o.recent ? "picker-recent" : undefined}
                aria-selected={o.id === chosen}
                aria-disabled={o.disabled || undefined}
                data-active={i === active || undefined}
                onClick={(e) => {
                  if (o.disabled) return;
                  pick(o);
                  // On a phone, put the keyboard away: the choice is made.
                  if (!o.recent && (e.nativeEvent as PointerEvent).pointerType === "touch") input.current?.blur();
                }}
              >
                {o.recent ? <Icon name="clock" /> : null}
                {o.place}
                {o.about ? (
                  <span className="muted">
                    <span className="picker-dot"> · </span>
                    {o.about}
                  </span>
                ) : null}
                {o.note ? <span className="muted">{` (${o.note})`}</span> : null}
              </li>
            </Fragment>
          ))}
        </ul>
        {typed && matches.length === 0 ? <p className="muted picker-none">לא מצאנו דירה כזו. נסו רחוב או שם דייר.</p> : null}
      </div>
      <span role="status" className="visually-hidden">
        {open && typed ? (matches.length === 1 ? "נמצאה דירה אחת" : `נמצאו ${matches.length} דירות`) : ""}
      </span>
    </div>
  );
}
