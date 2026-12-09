"use client";

import { motion, useReducedMotion } from "framer-motion";

export function CardStage() {
  const reduceMotion = useReducedMotion();

  return (
    <motion.div
      aria-label="A preview of collectible art cards"
      className="card-stage"
      role="img"
      initial={reduceMotion ? false : { opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.6, ease: "easeOut" }}
    >
      <div className="art-card card-back">
        <span className="card-number">03 / 12</span>
        <span className="moon-art" aria-hidden="true">☾</span>
        <span className="card-caption">blue hour</span>
      </div>
      <div className="art-card card-front">
        <span className="card-number">07 / 12</span>
        <span className="sun-art" aria-hidden="true">✳</span>
        <span className="card-caption">first light</span>
      </div>
      <span className="floating-sticker sticker-top">sample pull <span aria-hidden="true">✦</span></span>
      <span className="floating-sticker sticker-bottom"><span aria-hidden="true">✳</span> keep what you love</span>
    </motion.div>
  );
}
