import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { Lock, X } from "lucide-react";

import { Input } from "~/components/ui/input";
import { searchAutocomplete, type AutocompleteItem } from "~/lib/autocomplete";
import type { CatalogAutocompletePack } from "~/lib/gamepack";
import { cn } from "~/lib/utils";

const MIN_QUERY_LENGTH = 2;
const SCREEN_MARGIN_PX = 10;
const LIST_MAX_PX = 224;
const LIST_MIN_PX = 112;

/**
 * Moves the field to the top of what is visible above the on-screen keyboard and fits the list in
 * the space below it. iOS only scrolls when the input itself is covered, never for the list.
 */
function useRoomForSuggestions(active: boolean) {
  const fieldRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!active || !viewport || !window.matchMedia("(pointer: coarse)").matches) {
      return;
    }

    const align = () => {
      const field = fieldRef.current;
      if (!field) {
        return;
      }

      const { top, height } = field.getBoundingClientRect();
      const listSpace = viewport.height - height - SCREEN_MARGIN_PX * 3;
      field.style.setProperty("--list-max", `${Math.max(LIST_MIN_PX, Math.min(LIST_MAX_PX, listSpace))}px`);
      const distance = top - viewport.offsetTop - SCREEN_MARGIN_PX;
      if (Math.abs(distance) > 4) {
        window.scrollBy({ top: distance, behavior: "smooth" });
      }
    };

    // Once the record above has finished shrinking, and again whenever the keyboard changes size.
    const settleTimer = window.setTimeout(align, 320);
    viewport.addEventListener("resize", align);
    return () => {
      window.clearTimeout(settleTimer);
      viewport.removeEventListener("resize", align);
    };
  }, [active]);

  return fieldRef;
}

/**
 * Search-and-pick answer field. A picked answer turns into a "locked" sticker so it is obvious what
 * counts; tapping it opens the search again.
 */
export function GuessField({
  id,
  label,
  placeholder,
  index,
  query,
  selected,
  focused,
  disabled,
  inputRef,
  onFocusChange,
  onQueryChange,
  onSelect,
  onClear,
}: {
  id: string;
  label: string;
  placeholder: string;
  index: CatalogAutocompletePack["tracks"];
  query: string;
  selected: AutocompleteItem | null;
  focused: boolean;
  disabled: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
  onFocusChange: (focused: boolean) => void;
  onQueryChange: (query: string) => void;
  onSelect: (item: AutocompleteItem) => void;
  onClear: () => void;
}) {
  const [activeIndex, setActiveIndex] = useState(0);
  const fieldRef = useRoomForSuggestions(focused && !selected);
  const open = focused && !disabled && !selected && query.trim().length >= MIN_QUERY_LENGTH;
  const suggestions = useMemo(() => (open ? searchAutocomplete(index, query, 8) : []), [index, open, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [suggestions]);

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!open || suggestions.length === 0) {
      return;
    }

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActiveIndex((current) => (current + step + suggestions.length) % suggestions.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const suggestion = suggestions[activeIndex];
      if (suggestion) {
        onSelect(suggestion);
      }
    } else if (event.key === "Escape") {
      event.preventDefault();
      onFocusChange(false);
    }
  };

  if (selected) {
    return (
      <div>
        <p className="mb-1 text-lg font-bold">{label}</p>
        <button
          type="button"
          onClick={onClear}
          disabled={disabled}
          aria-label={`${label}: ${selected.display}. Tap to change.`}
          className="press animate-stamp flex min-h-14 w-full items-center gap-3 rounded-2xl border-[3px] border-ink bg-mint px-4 py-2 text-left text-ink shadow-[0_4px_0_var(--ink)]"
        >
          <Lock className="h-5 w-5 shrink-0" strokeWidth={3} aria-hidden="true" />
          <span className="line-clamp-2 min-w-0 flex-1 text-xl font-bold leading-tight">{selected.display}</span>
          <X className="h-6 w-6 shrink-0" strokeWidth={3} aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <div ref={fieldRef} className="relative z-20 focus-within:z-30">
      <label htmlFor={id} className="mb-1 block text-lg font-bold">
        {label}
      </label>
      <Input
        id={id}
        ref={inputRef}
        className="h-14 text-xl"
        placeholder={placeholder}
        value={query}
        onChange={(event) => onQueryChange(event.target.value)}
        onFocus={() => onFocusChange(true)}
        onBlur={() => onFocusChange(false)}
        onKeyDown={onKeyDown}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        enterKeyHint="done"
        role="combobox"
        aria-autocomplete="list"
        aria-controls={`${id}-listbox`}
        aria-expanded={open}
        aria-activedescendant={open && suggestions.length > 0 ? `${id}-option-${activeIndex}` : undefined}
        disabled={disabled}
      />
      {open ? (
        <ul
          id={`${id}-listbox`}
          role="listbox"
          aria-label={label}
          className="sticker absolute inset-x-0 top-[calc(100%+0.4rem)] max-h-[var(--list-max,14rem)] overflow-y-auto overscroll-contain rounded-2xl"
          // Keeps the input focused while the list is tapped or scrolled.
          onMouseDown={(event) => event.preventDefault()}
        >
          {suggestions.map((suggestion, suggestionIndex) => (
            <li
              key={suggestion.id}
              id={`${id}-option-${suggestionIndex}`}
              role="option"
              aria-selected={activeIndex === suggestionIndex}
              onMouseEnter={() => setActiveIndex(suggestionIndex)}
              onClick={() => onSelect(suggestion)}
              className={cn(
                "cursor-pointer border-b-2 border-ink/10 px-4 py-3 text-lg font-semibold leading-tight last:border-b-0 active:bg-mint",
                activeIndex === suggestionIndex && "bg-butter",
              )}
            >
              {suggestion.display}
            </li>
          ))}
          {suggestions.length === 0 ? (
            <li className="px-4 py-3 text-lg font-semibold text-ink-soft">Not in tonight's records.</li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}
