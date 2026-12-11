import { Brand } from "@/components/broadcast";

/** The wordmark, and the TMDb attribution its terms of use require. */
export function Footer() {
  return (
    <footer className="foot">
      <div className="wrap">
        <p>
          <Brand small />
        </p>
        <p>
          Episode data from{" "}
          <a href="https://www.themoviedb.org" target="_blank" rel="noopener noreferrer">
            TMDb
          </a>
          . This product uses the TMDB API but is not endorsed or certified by TMDB.
        </p>
      </div>
    </footer>
  );
}
