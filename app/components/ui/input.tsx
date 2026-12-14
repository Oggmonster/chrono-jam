import * as React from "react";

import { cn } from "~/lib/utils";

// text-base (16px) or larger is required: iOS zooms the page when a smaller input is focused.
function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "flex h-12 w-full rounded-2xl border-[3px] border-ink bg-white px-4 text-base font-semibold text-ink outline-none transition-[background-color,box-shadow] duration-150 placeholder:font-medium placeholder:text-ink-soft focus-visible:bg-[#fff8dc] focus-visible:shadow-[0_0_0_4px_var(--butter)] disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
