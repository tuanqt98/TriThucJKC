"use client";

import Image from "next/image";
import type { CSSProperties } from "react";
import styles from "./seasonal-hero.module.css";
import { useSeasonalTheme } from "./seasonal-theme";

const greetings = {
  christmas: "Giáng sinh an lành",
  tet: "Chúc mừng năm mới",
};

export function ThemeControl() {
  const { preference, setPreference } = useSeasonalTheme();
  return (
    <label className={styles.control}>
      <span aria-hidden="true" className={styles.sparkle}>
        ✦
      </span>
      <span>Giao diện</span>
      <select
        aria-label="Giao diện"
        value={preference}
        onChange={(event) =>
          setPreference(event.currentTarget.value as typeof preference)
        }
      >
        <option value="auto">Tự động theo mùa</option>
        <option value="standard">Tiêu chuẩn</option>
        <option value="christmas">Giáng sinh</option>
        <option value="tet">Tết Nguyên Đán</option>
      </select>
    </label>
  );
}

const particles = [
  [7, 11, 3],
  [16, 54, 2],
  [29, 23, 4],
  [38, 78, 2],
  [49, 13, 3],
  [57, 62, 2],
  [64, 25, 4],
  [70, 81, 2],
  [77, 9, 3],
  [84, 42, 4],
  [92, 18, 3],
  [96, 64, 2],
];

export function SeasonalHero({ season }: { season: keyof typeof greetings }) {
  return (
    <section className={`${styles.hero} ${season === "tet" ? styles.tet : ""}`}>
      <picture className={styles.art}>
        <source
          media="(max-width: 767px)"
          srcSet={`/images/seasonal/${season}-mobile.webp`}
        />
        <Image
          src={`/images/seasonal/${season}.webp`}
          alt=""
          fill
          unoptimized
          loading="eager"
        />
      </picture>
      <div className={styles.shade} aria-hidden="true" />
      <div className={styles.particles} aria-hidden="true">
        {particles.map(([x, y, size], index) => (
          <span
            key={x}
            style={
              {
                "--x": `${x}%`,
                "--y": `${y}%`,
                "--size": `${size}px`,
                "--delay": `${(index % 4) * 90}ms`,
              } as CSSProperties
            }
          />
        ))}
      </div>
      <div className={styles.copy}>
        <p className={styles.greeting}>{greetings[season]}</p>
        <h1>Chào anh/chị, hôm nay bạn cần gì?</h1>
      </div>
    </section>
  );
}
