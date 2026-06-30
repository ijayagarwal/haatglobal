import { redirect } from "next/navigation";

/**
 * /requests — the category demand hub now lives inline on /c (the categories
 * page), so buyers can vote without an extra hop. This path stays valid for
 * old links by redirecting to the vote section.
 */
export default function RequestsPage() {
  redirect("/c#vote");
}
