import Image from "next/image";

/**
 * <CollectionMosaic /> — a collection's cover, built from the pieces inside it.
 *
 * Collections used to render one product photo stretched full-bleed behind a
 * dark gradient. That's where the flatness came from: a single shot cropped
 * to 16:9 tells you nothing about the edit, and the gradient muddied whatever
 * colour the photo had. A mosaic of the actual pieces reads richer *and*
 * answers the only question a collection card has to answer — what's in it.
 *
 * The layout adapts to how many photos exist, so a two-product collection
 * doesn't render three empty holes:
 *   4+ → 2×2
 *   3  → one tall hero beside two stacked
 *   2  → side by side
 *   1  → full bleed
 *   0  → tinted monogram (a brand-new collection with nothing published yet)
 *
 * Pure presentation, no client JS — the hover motion is CSS on the parent's
 * `group`.
 */
export function CollectionMosaic({
  photos,
  name,
  tint,
  priority = false,
  sizes = "(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw",
}: {
  photos: string[];
  name: string;
  /** Fallback wash when the collection has no published photos yet. */
  tint: string;
  priority?: boolean;
  sizes?: string;
}) {
  const shots = photos.slice(0, 4);

  if (shots.length === 0) {
    return (
      <div
        className="flex h-full w-full items-center justify-center"
        style={{ backgroundColor: tint }}
      >
        <span aria-hidden className="font-serif text-ink/15 text-[64px] leading-none">
          {name.charAt(0)}
        </span>
      </div>
    );
  }

  // One shot: fill the frame.
  if (shots.length === 1) {
    return <Tile url={shots[0]} name={name} priority={priority} sizes={sizes} />;
  }

  // Two: a clean vertical split.
  if (shots.length === 2) {
    return (
      <div className="grid h-full w-full grid-cols-2 gap-[2px]">
        {shots.map((url, i) => (
          <Tile key={url} url={url} name={name} priority={priority && i === 0} sizes={sizes} />
        ))}
      </div>
    );
  }

  // Three: one tall piece leads, two stack beside it — the editorial
  // arrangement, not three equal slices.
  if (shots.length === 3) {
    return (
      <div className="grid h-full w-full grid-cols-2 grid-rows-2 gap-[2px]">
        <div className="relative row-span-2">
          <Tile url={shots[0]} name={name} priority={priority} sizes={sizes} />
        </div>
        <Tile url={shots[1]} name={name} sizes={sizes} />
        <Tile url={shots[2]} name={name} sizes={sizes} />
      </div>
    );
  }

  return (
    <div className="grid h-full w-full grid-cols-2 grid-rows-2 gap-[2px]">
      {shots.map((url, i) => (
        <Tile key={url} url={url} name={name} priority={priority && i === 0} sizes={sizes} />
      ))}
    </div>
  );
}

function Tile({
  url,
  name,
  priority = false,
  sizes,
}: {
  url: string;
  name: string;
  priority?: boolean;
  sizes: string;
}) {
  return (
    <div className="bg-bone-d relative h-full w-full overflow-hidden">
      <Image
        src={url}
        alt=""
        aria-hidden
        fill
        priority={priority}
        sizes={sizes}
        // The lift belongs to the whole card, so the scale is driven by the
        // parent's group-hover rather than a per-tile hover.
        className="object-cover transition-transform duration-500 ease-[var(--ease-signature)] group-hover:scale-[1.04]"
      />
      <span className="sr-only">{`From the ${name} collection`}</span>
    </div>
  );
}
