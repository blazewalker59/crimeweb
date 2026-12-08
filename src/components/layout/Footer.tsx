/** The TMDb attribution its terms of use require. */
export function Footer() {
  return (
    <footer className="mx-auto mt-16 w-full max-w-3xl border-t border-rule px-4 pt-5 pb-10 text-xs text-ink-3">
      Episode data from{" "}
      <a
        href="https://www.themoviedb.org"
        target="_blank"
        rel="noopener noreferrer"
        className="underline underline-offset-2 hover:text-ink"
      >
        TMDb
      </a>
      . This product uses the TMDB API but is not endorsed or certified by TMDB.
    </footer>
  );
}
