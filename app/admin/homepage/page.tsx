import { asc } from "drizzle-orm";
import Image from "next/image";
import { HeroSlideForm, RecognitionLogoForm } from "@/components/admin/HomepageForms";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { heroSlides, recognitionLogos } from "@/lib/db/schema";
import {
  deleteHeroSlide,
  deleteRecognitionLogo,
  moveHeroSlide,
  setHeroSlideActive,
  setRecognitionLogoActive,
  updateHeroSlideFraming,
  updateRecognitionLogoGroup,
} from "@/lib/home/admin-actions";
import { formatDate } from "@/lib/i18n/format";

export const metadata = { title: "Homepage · Admin" };
export const dynamic = "force-dynamic";

const MINI_FIELD =
  "border-mist bg-paper text-caption focus:border-ink rounded-xs border px-2 py-1 outline-none";
const MINI_NUM = `${MINI_FIELD} w-14 tabular-nums`;

/** Groups the picker offers; legacy rows fall back to supported_by. */
const LIVE_GROUPS: string[] = ["grant_from", "backed_by", "supported_by", "featured_in"];

/**
 * /admin/homepage — the hero slideshow and the recognition strip.
 *
 * Both were hardcoded before. They're the two surfaces that change most
 * often and least deserve a deploy each time.
 */
export default async function AdminHomepagePage() {
  await requireAdmin("/admin/homepage");

  const [slides, logos] = await Promise.all([
    db.select().from(heroSlides).orderBy(asc(heroSlides.position), asc(heroSlides.createdAt)),
    db
      .select()
      .from(recognitionLogos)
      .orderBy(asc(recognitionLogos.position), asc(recognitionLogos.name)),
  ]);

  return (
    <div className="mx-auto max-w-5xl px-6 py-10 md:px-8">
      <header className="mb-8">
        <p className="text-label text-stone mb-2 uppercase tracking-[2px]">Homepage</p>
        <h1 className="font-serif text-h1 text-ink mb-2">Hero &amp; recognition</h1>
        <p className="text-body text-stone max-w-prose">
          The banner at the top of the storefront and the trust strip beneath it. With no active
          slides the homepage falls back to the featured-collection hero, so it's never blank.
        </p>
      </header>

      <section className="mb-14">
        <h2 className="font-serif text-h3 text-ink mb-1">Hero slides</h2>
        <p className="text-body-sm text-stone mb-4">
          Shown in order, one every six seconds. Video slides run to the end of the clip instead.
        </p>

        {slides.length > 0 && (
          <ul className="border-mist bg-paper rounded-card divide-mist mb-6 divide-y border">
            {slides.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-3 p-4">
                <div className="border-mist bg-bone-d relative h-14 w-24 shrink-0 overflow-hidden rounded-xs border">
                  {s.kind === "image" || s.posterUrl ? (
                    <Image
                      src={s.kind === "video" ? (s.posterUrl ?? s.mediaUrl) : s.mediaUrl}
                      alt=""
                      fill
                      sizes="96px"
                      className="object-cover"
                    />
                  ) : (
                    <span className="text-caption text-stone flex h-full items-center justify-center">
                      video
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-body text-ink truncate font-serif">
                    {s.headline}
                    {!s.active && <span className="text-stone ms-2 text-body-sm">· paused</span>}
                  </p>
                  <p className="text-caption text-stone">
                    {s.kind} · position {s.position} · {s.fit} · focus {s.focalX}/{s.focalY}
                    {s.startsAt && ` · from ${formatDate(s.startsAt)}`}
                    {s.endsAt && ` · until ${formatDate(s.endsAt)}`}
                  </p>
                  {/* Re-framing is the one hero edit worth doing in place: a
                      crop can only really be judged once it's on the live
                      page, and delete-and-re-add to nudge a focal point is
                      the friction that leaves banners badly cropped. */}
                  <form
                    action={updateHeroSlideFraming}
                    className="mt-2 flex flex-wrap items-center gap-1.5"
                  >
                    <input type="hidden" name="id" value={s.id} />
                    <select
                      name="fit"
                      defaultValue={s.fit}
                      className={MINI_FIELD}
                      aria-label="How it fills the frame"
                    >
                      <option value="cover">Fill</option>
                      <option value="contain">Whole image</option>
                    </select>
                    <input
                      type="number"
                      name="focalX"
                      min={0}
                      max={100}
                      defaultValue={s.focalX}
                      className={MINI_NUM}
                      aria-label="Focus across, percent"
                    />
                    <input
                      type="number"
                      name="focalY"
                      min={0}
                      max={100}
                      defaultValue={s.focalY}
                      className={MINI_NUM}
                      aria-label="Focus down, percent"
                    />
                    <SmallButton>Re-frame</SmallButton>
                  </form>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  <OrderButton id={s.id} delta={-1} label="Move up" glyph="↑" />
                  <OrderButton id={s.id} delta={1} label="Move down" glyph="↓" />
                  <form action={setHeroSlideActive}>
                    <input type="hidden" name="id" value={s.id} />
                    <input type="hidden" name="active" value={s.active ? "false" : "true"} />
                    <SmallButton>{s.active ? "Pause" : "Resume"}</SmallButton>
                  </form>
                  <form action={deleteHeroSlide}>
                    <input type="hidden" name="id" value={s.id} />
                    <SmallButton danger>Delete</SmallButton>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}

        <HeroSlideForm />
      </section>

      <section>
        <h2 className="font-serif text-h3 text-ink mb-1">Recognition strip</h2>
        <p className="text-body-sm text-stone mb-4 max-w-prose">
          Logos scroll above the footer in one strip, each captioned with what that organisation
          actually did — gave a grant, backed or supported haat, or featured it. Pick the one that
          is literally true: an unqualified logo wall reads as an endorsement from everyone on it.
        </p>

        {logos.length > 0 && (
          <ul className="border-mist bg-paper rounded-card divide-mist mb-6 divide-y border">
            {logos.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-3 p-4">
                <div className="relative h-8 w-24 shrink-0">
                  <Image
                    src={l.logoUrl}
                    alt={l.name}
                    fill
                    sizes="96px"
                    className="object-contain"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-body text-ink">
                    {l.name}
                    {!l.active && <span className="text-stone ms-2 text-body-sm">· hidden</span>}
                  </p>
                  {/* Editable in place. The seed defaults every logo to the
                      least-overclaiming label, so this is the field most
                      likely to need correcting on rows that already exist —
                      making the honest label the cheap one to pick. */}
                  <form
                    action={updateRecognitionLogoGroup}
                    className="mt-1 flex flex-wrap items-center gap-1.5"
                  >
                    <input type="hidden" name="id" value={l.id} />
                    <select
                      name="group"
                      defaultValue={LIVE_GROUPS.includes(l.group) ? l.group : "supported_by"}
                      className={MINI_FIELD}
                      aria-label={`Relationship for ${l.name}`}
                    >
                      <option value="grant_from">Grant from</option>
                      <option value="backed_by">Backed by</option>
                      <option value="supported_by">Supported by</option>
                      <option value="featured_in">Featured in</option>
                    </select>
                    <SmallButton>Save</SmallButton>
                    <span className="text-caption text-stone">position {l.position}</span>
                  </form>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <form action={setRecognitionLogoActive}>
                    <input type="hidden" name="id" value={l.id} />
                    <input type="hidden" name="active" value={l.active ? "false" : "true"} />
                    <SmallButton>{l.active ? "Hide" : "Show"}</SmallButton>
                  </form>
                  <form action={deleteRecognitionLogo}>
                    <input type="hidden" name="id" value={l.id} />
                    <SmallButton danger>Delete</SmallButton>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}

        <RecognitionLogoForm />
      </section>
    </div>
  );
}

function SmallButton({ children, danger }: { children: React.ReactNode; danger?: boolean }) {
  return (
    <button
      type="submit"
      className={
        danger
          ? "border-mist text-stone hover:border-madder hover:text-madder rounded-xs border px-3 py-1.5 text-body-sm transition-colors"
          : "border-mist text-stone hover:border-ink hover:text-ink rounded-xs border px-3 py-1.5 text-body-sm transition-colors"
      }
    >
      {children}
    </button>
  );
}

function OrderButton({
  id,
  delta,
  label,
  glyph,
}: {
  id: string;
  delta: number;
  label: string;
  glyph: string;
}) {
  return (
    <form action={moveHeroSlide}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="delta" value={String(delta)} />
      <button
        type="submit"
        aria-label={label}
        className="border-mist text-stone hover:border-ink hover:text-ink rounded-xs border px-2.5 py-1.5 text-body-sm transition-colors"
      >
        {glyph}
      </button>
    </form>
  );
}
