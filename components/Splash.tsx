"use client";

import { useEffect } from "react";

declare global {
  interface Window {
    __bgReady?: boolean;
    __bgSplashT0?: number;
  }
}

/** Pages call this once their data is on screen; the splash then hands off. */
export function splashReady() {
  if (typeof window === "undefined" || window.__bgReady) return;
  window.__bgReady = true;
  window.dispatchEvent(new Event("bg:ready"));
}

const INTRO_MS = 900;
/** Where the head sits in golfer.webp (fractions of the image box), matching the golfer-head.webp avatar crop. */
const HEAD = { x: 0.55, y: 0.26, w: 0.76 };
const FAILSAFE_MS = 10000;

/**
 * Cold-open intro: the mascot steps up, then glides into the header avatar (or the join screen's mascot).
 * The markup is server-rendered in the layout; an inline script there decides before first paint whether it shows
 * (once per session, never under Reduce Motion). This only runs the hand-off.
 */
export function SplashController() {
  useEffect(() => {
    const root = document.documentElement;
    const splash = document.querySelector<HTMLElement>(".splash");
    if (root.dataset.splash !== "on" || !splash) {
      splash?.remove();
      return;
    }
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      splash.remove();
      root.dataset.splash = "done";
    };
    const failsafe = window.setTimeout(finish, FAILSAFE_MS);

    const handOff = () => {
      const t0 = window.__bgSplashT0 ?? performance.now();
      const wait = Math.max(0, INTRO_MS - (performance.now() - t0));
      window.setTimeout(() => requestAnimationFrame(() => land()), wait);
    };

    const land = () => {
      if (finished) return;
      const mascot = splash.querySelector<HTMLElement>(".splash-mascot");
      const word = splash.querySelector<HTMLElement>(".splash-word");
      const target = document.querySelector<HTMLElement>(".avatar-btn img, .join-mascot img");
      splash.classList.add("landing"); // stops the breathing and swing so the glide starts from rest
      if (!mascot || !target) {
        splash.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, easing: "ease-out", fill: "forwards" }).onfinish = finish;
        return;
      }
      const a = mascot.getBoundingClientRect();
      const b = target.getBoundingClientRect();
      const avatar = target.closest(".avatar-btn") !== null;
      // The header avatar is a crop of the mascot's head, so the glide lands the head on it;
      // the join screen shows the same full art, so there the whole box lines up.
      const head = avatar ? HEAD : { x: 0.5, y: 0.5, w: 1 };
      const sx = b.width / (a.width * head.w);
      const cx = a.left + a.width / 2;
      const cy = a.bottom; // .splash-mascot scales from its feet (transform-origin 50% 100%)
      const hx = a.left + a.width * head.x;
      const hy = a.top + a.height * head.y;
      const dx = b.left + b.width / 2 - cx - sx * (hx - cx);
      const dy = b.top + b.height / 2 - cy - sx * (hy - cy);
      const ease = "cubic-bezier(.6, 0, .2, 1)";
      word?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: "ease-out", fill: "forwards" });
      splash.animate([{ backgroundColor: getComputedStyle(splash).backgroundColor }, { backgroundColor: "rgba(14, 32, 24, 0)" }], {
        duration: 340,
        easing: ease,
        fill: "forwards",
      });
      splash.querySelector<HTMLElement>(".splash-glow")?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 340, easing: ease, fill: "forwards" });
      const glide = mascot.animate(
        [
          { transform: "none", clipPath: `circle(150% at ${head.x * 100}% ${head.y * 100}%)` },
          // into the avatar, the body is trimmed away so only the head circle lands
          { transform: `translate(${dx}px, ${dy}px) scale(${sx})`, clipPath: `circle(${avatar ? (a.width * head.w) / 2 : a.width * 1.5}px at ${head.x * 100}% ${head.y * 100}%)` },
        ],
        { duration: 340, easing: ease, fill: "forwards" },
      );
      glide.onfinish = finish;
    };

    if (window.__bgReady) handOff();
    else window.addEventListener("bg:ready", handOff, { once: true });
    return () => {
      window.clearTimeout(failsafe);
      window.removeEventListener("bg:ready", handOff);
    };
  }, []);
  return null;
}

/** Decides before first paint whether the splash shows: once per tab session, never under Reduce Motion. */
export const SPLASH_GATE = `(function(){var r=document.documentElement;try{if(sessionStorage.getItem('bg:splashed')||matchMedia('(prefers-reduced-motion: reduce)').matches){r.dataset.splash='skip';return}sessionStorage.setItem('bg:splashed','1');r.dataset.splash='on';window.__bgSplashT0=performance.now()}catch(e){r.dataset.splash='skip'}})()`;
