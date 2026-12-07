/**
 * Footer — the brand line and the TMDb attribution its terms of use require.
 * Bottom margin on phones clears the tab bar.
 */
export function Footer() {
  return (
    <footer className="mt-24 mb-20 border-t border-line pt-7 pb-10 text-xs text-bone-3 md:mb-0">
      <div className="mx-auto flex max-w-[1320px] flex-col gap-2 px-[18px] sm:px-10 md:flex-row md:justify-between">
        <span>
          <span className="font-display text-sm text-bone-2">CrimeWeb</span> — true crime, followed
          as a story.
        </span>
        <span>
          Episode data from{" "}
          <a
            href="https://www.themoviedb.org"
            target="_blank"
            rel="noopener noreferrer"
            className="text-bone-2 underline decoration-line-2 underline-offset-2 hover:text-bone"
          >
            TMDb
          </a>
          . This product uses the TMDB API but is not endorsed or certified by TMDB.
        </span>
      </div>
    </footer>
  );
}
