import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
} from "react-router";

import { CatMascot } from "~/components/game/cat-mascot";
import type { Route } from "./+types/root";
import "./app.css";

export const links: Route.LinksFunction = () => [
  { rel: "preconnect", href: "https://fonts.googleapis.com" },
  {
    rel: "preconnect",
    href: "https://fonts.gstatic.com",
    crossOrigin: "anonymous",
  },
  {
    rel: "stylesheet",
    href: "https://fonts.googleapis.com/css2?family=Bungee&family=Familjen+Grotesk:wght@400;500;600;700&display=swap",
  },
];

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="theme-color" content="#8edcec" />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return <Outlet />;
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let message = "Oops!";
  let details = "An unexpected error occurred.";
  let stack: string | undefined;

  if (isRouteErrorResponse(error)) {
    message = error.status === 404 ? "404" : "Error";
    details =
      error.status === 404
        ? "The requested page could not be found."
        : error.statusText || details;
  } else if (import.meta.env.DEV && error && error instanceof Error) {
    details = error.message;
    stack = error.stack;
  }

  return (
    <main className="scene" data-scene="miss">
      <div className="scene-grooves" aria-hidden="true" />
      <section className="mx-auto flex max-w-lg flex-col items-center gap-4 pt-16 text-center">
        <CatMascot mood="sad" size="lg" />
        <h1 className="font-display text-5xl">{message}</h1>
        <p className="text-lg font-medium">{details}</p>
        <a href="/" className="text-lg font-bold underline">
          Back to the start
        </a>
        {stack ? (
          <pre className="w-full overflow-x-auto rounded-2xl bg-white p-4 text-left text-xs">
            <code>{stack}</code>
          </pre>
        ) : null}
      </section>
    </main>
  );
}
