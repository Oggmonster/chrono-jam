import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "~/lib/utils";

const badgeVariants = cva(
  "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border-2 border-ink px-3 py-0.5 text-sm font-bold text-ink",
  {
    variants: {
      variant: {
        default: "bg-white",
        success: "bg-mint",
        warning: "bg-butter",
        danger: "bg-coral",
        info: "bg-sky",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

function Badge({ className, variant, ...props }: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
