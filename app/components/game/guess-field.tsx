import { useEffect, useMemo, useState, type KeyboardEvent, type RefObject } from "react";
import { Lock, X } from "lucide-react";

import { Input } from "~/components/ui/input";
import { searchAutocomplete, type AutocompleteItem } from "~/lib/autocomplete";
import type { CatalogAutocompletePack } from "~/lib/gamepack";
import { cn } from "~/lib/utils";

const MIN_QUERY_LENGTH = 2;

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
    <div className="relative z-20 focus-within:z-30">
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
          className="sticker absolute inset-x-0 top-[calc(100%+0.4rem)] max-h-56 overflow-y-auto overscroll-contain rounded-2xl"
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
