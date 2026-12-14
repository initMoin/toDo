import { AppFrame } from "@/components/AppFrame";
import { CollabsView } from "@/features/account/CollabsView";

export default async function AccountCollabsPage({
  searchParams,
}: {
  searchParams?: Promise<{ invitation?: string }> | { invitation?: string };
}) {
  const params = await searchParams;
  return <AppFrame mode="account-detail" title="collabs"><CollabsView invitationID={params?.invitation} /></AppFrame>;
}
