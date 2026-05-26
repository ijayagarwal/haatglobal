import { redirect } from "next/navigation";
import { SellerAccountForm } from "@/components/seller/SellerAccountForm";
import { getProfile } from "@/lib/auth/session";

export const metadata = {
  title: "Become a seller",
};

export default async function SellerAccountPage() {
  // Already a seller? Skip ahead. Already a buyer? They continue here to upgrade.
  const profile = await getProfile();
  if (profile?.type === "seller") {
    redirect("/seller/signup/business");
  }
  return <SellerAccountForm />;
}
