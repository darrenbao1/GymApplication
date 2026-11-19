import { ProfileView } from "@/components/profile-view";
import { getSession } from "@/lib/session";

export default async function ProfilePage() {
  const session = await getSession();
  return <ProfileView image={session?.user.image} />;
}
