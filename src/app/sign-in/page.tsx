import { redirect } from "next/navigation";
import { SignIn } from "@/components/sign-in";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  if (
    process.env.DATABASE_URL &&
    process.env.BETTER_AUTH_SECRET &&
    (await getSession())
  )
    redirect("/workout");
  const configured = Boolean(
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET,
  );
  return (
    <SignIn
      configured={configured}
      oauthError={Boolean((await searchParams).error)}
    />
  );
}
