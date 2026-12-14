import { AppHandoffView } from "@/features/auth/AppHandoffView";

export default async function HandoffPage({
  searchParams,
}: {
  searchParams?: Promise<{ request?: string; code?: string; return_to?: string }> | { request?: string; code?: string; return_to?: string };
}) {
  const params = await searchParams;
  return <AppHandoffView requestID={params?.request} code={params?.code} returnTo={params?.return_to} />;
}
