import s from "./PageArt.module.css";

/** A page heading's picture: a file in public/studio, fetched only by the page that shows it. */
export default function PageArt({ name }: Readonly<{ name: string }>) {
  return <img className={s.art} src={`/studio/art-${name}.svg`} alt="" width={138} height={88} loading="lazy" decoding="async" />;
}
