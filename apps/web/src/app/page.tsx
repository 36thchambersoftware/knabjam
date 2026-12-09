import Link from "next/link";
import { Button } from "@knabjam/ui";
import { CardStage } from "../components/card-stage";
import { AccountNav } from "../components/account-nav";

const featuredCollections = [
  {
    artist: "Artist example 01",
    cards: "12 cards",
    color: "mint",
    name: "Small Hours",
    note: "Little scenes from the edge of sleep.",
  },
  {
    artist: "Artist example 02",
    cards: "8 cards",
    color: "peach",
    name: "Pocket Worlds",
    note: "Tiny places with room to get lost.",
  },
  {
    artist: "Artist example 03",
    cards: "16 cards",
    color: "lilac",
    name: "Soft Signals",
    note: "A field guide to everyday wonder.",
  },
] as const;

export default function Home() {
  return (
    <main className="page-shell">
      <header className="site-header">
        <Link aria-label="Knabjam home" className="wordmark" href="/">
          knabjam<span aria-hidden="true">✳</span>
        </Link>
        <nav aria-label="Main navigation" className="main-nav">
          <a aria-current="page" href="#discover">Discover</a>
          <a href="#how-it-works">How it works</a>
        </nav>
        <AccountNav />
      </header>

      <section aria-labelledby="hero-title" className="hero">
        <div className="hero-copy">
          <p className="eyebrow"><span aria-hidden="true">✦</span> A little art, a lot of joy</p>
          <h1 id="hero-title">Good things<br />come in <em>cards.</em></h1>
          <p className="hero-description">
            Find artists you love. Open a pack. Keep the pieces that feel like you.
          </p>
          <div className="hero-actions">
            <Button asChild>
              <a href="#discover">Explore collections <span aria-hidden="true">↗</span></a>
            </Button>
            <a className="text-link" href="#how-it-works">How Knabjam works</a>
          </div>
          <p className="hero-footnote"><span aria-hidden="true">●</span> Made for the joy of collecting</p>
        </div>
        <CardStage />
      </section>

      <section aria-labelledby="discover-title" className="discover-section" id="discover">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Visual concept · sample collections</p>
            <h2 id="discover-title">Made by artists, <em>kept by you.</em></h2>
          </div>
          <a className="text-link" href="#discover">Browse all <span aria-hidden="true">↗</span></a>
        </div>
        <div className="collection-grid">
          {featuredCollections.map((collection, index) => (
            <article className={`collection-card ${collection.color}`} key={collection.name}>
              <div aria-hidden="true" className="collection-art">
                <span className="collection-art-symbol">{["☾", "◌", "✳"][index]}</span>
                <span className="collection-art-label">KNABJAM · 2026</span>
              </div>
              <div className="collection-info">
                <div>
                  <h3>{collection.name}</h3>
                  <p>{collection.artist} <span aria-hidden="true">·</span> {collection.cards}</p>
                </div>
                <span aria-hidden="true" className="collection-arrow">↗</span>
              </div>
              <p className="collection-note">{collection.note}</p>
            </article>
          ))}
        </div>
        <p className="preview-disclaimer">
          Sample art and titles show the design direction; no collections are live yet.
        </p>
      </section>

      <section aria-labelledby="how-title" className="how-section" id="how-it-works">
        <p className="eyebrow">The nice and simple version</p>
        <h2 id="how-title">Find your next <em>favorite thing.</em></h2>
        <ol className="steps">
          <li><span>01</span><h3>Pick a collection</h3><p>Browse original sets from artists around the world.</p></li>
          <li><span>02</span><h3>Open a pack</h3><p>See the odds up front. Enjoy the little reveal.</p></li>
          <li><span>03</span><h3>Make it yours</h3><p>Build your binder, find your favorites, trade with care.</p></li>
        </ol>
      </section>

      <footer className="site-footer">
        <Link aria-label="Knabjam home" className="wordmark" href="/">knabjam<span aria-hidden="true">✳</span></Link>
        <p>Collect art. Keep the feeling.</p>
        <span>© 2026 Knabjam</span>
      </footer>
    </main>
  );
}
