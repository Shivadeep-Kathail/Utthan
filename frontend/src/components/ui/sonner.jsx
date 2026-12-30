"use client"

import { useSyncExternalStore } from "react";
import { Toaster as Sonner } from "sonner";
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"
import { isDarkTheme, watchTheme } from "@/utils/theme"

/**
 * Sonner toaster adapted for Vite (no next-themes dependency).
 * Theme detection reads the `dark` class on <html> instead.
 */

const Toaster = ({
  ...props
}) => {
  // The Navbar toggle can change the theme at any time
  const theme = useSyncExternalStore(watchTheme, isDarkTheme) ? 'dark' : 'light';

  return (
    <Sonner
      theme={theme}
      className="toaster group print:hidden"
      icons={{
        success: (
          <CircleCheckIcon className="size-5 text-success" />
        ),
        info: (
          <InfoIcon className="size-5" />
        ),
        warning: (
          <TriangleAlertIcon className="size-5 text-warning" />
        ),
        error: (
          <OctagonXIcon className="size-5 text-destructive" />
        ),
        loading: (
          <Loader2Icon className="size-5 animate-spin" />
        ),
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius-xl)",
          fontFamily: "var(--font-sans)"
        }
      }
      toastOptions={{
        classNames: {
          toast: "cn-toast",
        },
      }}
      {...props} />
  );
}

export { Toaster }
