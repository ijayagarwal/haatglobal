import { eq } from "drizzle-orm";
import Link from "next/link";
import { StoryDetailsForm } from "@/components/seller/StoryDetailsForm";
import { StoryPhotoUploader } from "@/components/seller/StoryPhotoUploader";
import { StoryPublishToggle } from "@/components/seller/StoryPublishToggle";
import { StoryVideoUploader } from "@/components/seller/StoryVideoUploader";
import { requireSeller } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { sellers } from "@/lib/db/schema";
import { getSellerByUserId } from "@/lib/seller/onboarding";
import { ensureSellerStorySetup } from "@/lib/seller/story";
import { storyPublicUrl } from "@/lib/storage/story";
import { storyVideoPublicUrl } from "@/lib/storage/story-video";

export const metadata = { title: "Your story" };

/**
 * /seller/settings/story — the artisan's public page editor.
 *
 * Three independent sections, each saved by its own Server Action:
 *   • Details (bio / craft / origin / languages)
 *   • Workshop photos
 *   • Workshop videos
 *   • Publish toggle
 *
 * Publishing flips sellers.story_published; the public /sellers/{slug}
 * page is revalidated within seconds of every save.
 */
export default async function SellerStorySettingsPage() {
  const profile = await requireSeller("/seller/settings/story");
  const seller = await getSellerByUserId(profile.id);
  if (!seller) {
    // Should never happen — requireSeller guarantees a seller profile.
    return null;
  }

  const story = await ensureSellerStorySetup(seller.id, seller.businessName);

  // Refresh sellers in case ensureSellerStorySetup is the first call after a
  // tier/onboarding mutation.
  const [fresh] = await db
    .select({ storyPublished: sellers.storyPublished, languagesSpoken: sellers.languagesSpoken })
    .from(sellers)
    .where(eq(sellers.id, seller.id))
    .limit(1);

  const photos = (story.workshopPhotos ?? []).map((p) => ({
    path: p.path,
    publicUrl: storyPublicUrl(p.path),
  }));

  const videos = (story.workshopVideos ?? []).map((v) => ({
    path: v.path,
    publicUrl: storyVideoPublicUrl(v.path),
    caption: v.caption,
  }));

  return (
    <div className="max-w-2xl">
      <p className="text-label text-stone mb-2 uppercase tracking-[2px]">Settings</p>
      <h1 className="font-serif text-h1 mb-3">Your story</h1>
      <p className="text-body text-stone mb-10">
        This is what a buyer sees at{" "}
        <Link href={`/sellers/${story.slug}`} className="text-ink underline underline-offset-4">
          /sellers/{story.slug}
        </Link>
        . Tell it the way you'd tell a guest in your workshop — honest, specific, in your voice.
      </p>

      <section className="mb-12">
        <h2 className="font-serif text-h3 mb-4">Details</h2>
        <StoryDetailsForm
          defaults={{
            craft: story.craft,
            bio: story.bio,
            originStory: story.originStory,
            languagesSpoken: fresh?.languagesSpoken ?? [],
          }}
        />
      </section>

      <section className="mb-12">
        <h2 className="font-serif text-h3 mb-2">Workshop photos</h2>
        <p className="text-body-sm text-stone mb-4">
          The first photo is your hero. Upload your tools, your hands, your space — not just the
          finished products.
        </p>
        <StoryPhotoUploader photos={photos} />
      </section>

      <section className="mb-12">
        <h2 className="font-serif text-h3 mb-2">Workshop videos</h2>
        <p className="text-body-sm text-stone mb-4">
          A photograph can't show a craft being practised. A few seconds of the loom running, the
          block coming down, the kiln opening — that's what tells a buyer half a world away that
          this is real work by real hands.
        </p>
        <StoryVideoUploader videos={videos} />
      </section>

      <section>
        <h2 className="font-serif text-h3 mb-4">Visibility</h2>
        <StoryPublishToggle isPublished={Boolean(fresh?.storyPublished)} slug={story.slug} />
      </section>
    </div>
  );
}
