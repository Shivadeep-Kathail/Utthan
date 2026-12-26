/** The end of every page. Links come back when their pages exist. */
function Footer() {
  return (
    <footer className="mt-10 border-t border-border">
      <div className="mx-auto flex max-w-[74.5rem] flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-4 py-6 md:px-9">
        <p className="font-wordmark text-lg font-semibold">Utthan</p>
        <p className="text-sm text-muted-foreground">© {new Date().getFullYear()} Utthan</p>
      </div>
    </footer>
  );
}

export { Footer };
