import styles from "./youtube-lesson.module.css";

const youtubeHosts = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
]);

export function youtubeVideoId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port)
    return null;

  const [, first, second, ...rest] = url.pathname.replace(/\/$/, "").split("/");
  let id: string | null = null;
  if (url.hostname === "youtu.be" && second === undefined) {
    id = first;
  } else if (youtubeHosts.has(url.hostname)) {
    if (first === "watch" && second === undefined)
      id = url.searchParams.get("v");
    if (["shorts", "live", "embed"].includes(first) && !rest.length)
      id = second;
  } else if (
    url.hostname === "www.youtube-nocookie.com" &&
    first === "embed" &&
    !rest.length
  ) {
    id = second;
  }

  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

export function YouTubeLesson({ id, title }: { id: string; title: string }) {
  return (
    <iframe
      className={styles.player}
      src={`https://www.youtube-nocookie.com/embed/${id}?playsinline=1`}
      title={`Video YouTube · ${title}`}
      loading="lazy"
      referrerPolicy="strict-origin"
      allow="encrypted-media; picture-in-picture; fullscreen"
      allowFullScreen
    />
  );
}
