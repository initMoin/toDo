"use client";

import { Icon } from "@/components/Icon";
import { AccountSetupCard } from "@/features/auth/AccountSetupCard";
import { SignInCard } from "@/features/auth/SignInCard";
import { useAuth } from "@/features/auth/AuthProvider";
import {
  acceptCollabInvitation,
  cancelCollabInvitation,
  createCollab,
  deleteCollab,
  declineCollabInvitation,
  leaveCollab,
  loadCollabInvitationDetails,
  loadCollabInvitations,
  loadCollabMembers,
  loadCollaborationAccess,
  loadCollabs,
  removeCollabUser,
  sendCollabInvitation,
  updateCollab,
} from "@/features/todos/data";
import type { Collab, CollabAccess, CollabInvitation, CollabInvitationDetails, CollabMemberProfile } from "@/lib/types";
import { LoadingCard } from "@/components/StateCard";
import { ProfileAvatar } from "./ProfileAvatar";
import { supabase } from "@/lib/supabase";
import { useEffect, useMemo, useState, type FormEvent } from "react";

export function CollabsView({ invitationID }: { invitationID?: string }) {
  const { user } = useAuth();
  return <AccountCollabsView key={user?.id ?? "signed-out"} invitationID={invitationID} />;
}

function AccountCollabsView({ invitationID }: { invitationID?: string }) {
  const { user, isLoading, isConfigured, isResolved, webAccessState, profileImageCache } = useAuth();
  const memberViewerID = user?.id;
  const [collabs, setCollabs] = useState<Collab[]>([]);
  const [invitations, setInvitations] = useState<CollabInvitation[]>([]);
  const [incoming, setIncoming] = useState<CollabInvitationDetails[]>([]);
  const [collabAccess, setCollabAccess] = useState<CollabAccess | null>(null);
  const [selectedID, setSelectedID] = useState<string | null>(null);
  const [members, setMembers] = useState<CollabMemberProfile[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(true);
  const [isLoadingMembers, setIsLoadingMembers] = useState(false);
  const [membershipRevision, setMembershipRevision] = useState(0);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createName, setCreateName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user || !isResolved || !isConfigured) return undefined;
    let active = true;
    void Promise.all([loadCollabs(), loadCollabInvitations(), loadCollaborationAccess()])
      .then(async ([nextCollabs, nextInvitations, nextAccess]) => {
        if (!active) return;
        const nextIncoming = await Promise.all(
          nextInvitations
            .filter((invitation) => invitation.status === "pending" && invitation.inviter_user_id !== user.id)
            .map((invitation) => loadCollabInvitationDetails(invitation.id).catch(() => null)),
        );
        if (!active) return;
        if (invitationID && !nextIncoming.some((detail) => detail?.invitation_id === invitationID)) {
          const invitationDetail = await loadCollabInvitationDetails(invitationID).catch(() => null);
          if (invitationDetail) nextIncoming.push(invitationDetail);
        }
        setCollabs(nextCollabs);
        setInvitations(nextInvitations);
        setCollabAccess(nextAccess);
        setIncoming(nextIncoming.filter((detail): detail is CollabInvitationDetails => detail !== null));
        setSelectedID((current) => current && nextCollabs.some((collab) => collab.id === current) ? current : nextCollabs[0]?.id ?? null);
      })
      .catch((loadError) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Collabs could not be loaded.");
      })
      .finally(() => {
        if (active) setIsLoadingData(false);
      });
    return () => { active = false; };
  }, [invitationID, isConfigured, isResolved, user]);

  useEffect(() => {
    if (!selectedID || !memberViewerID || !isResolved || !supabase) {
      return undefined;
    }
    const client = supabase;
    const accountID = memberViewerID;
    const scope = profileImageCache.captureScope();
    let active = true;
    let requestID = 0;
    const refreshMembers = async () => {
      const currentRequest = ++requestID;
      if (!active || !profileImageCache.isCurrent(scope)) return;
      setIsLoadingMembers(true);
      profileImageCache.invalidate();
      try {
        const nextMembers = await loadCollabMembers(selectedID);
        if (active && currentRequest === requestID && profileImageCache.isCurrent(scope)) setMembers(nextMembers);
      } catch (loadError) {
        if (active && currentRequest === requestID && profileImageCache.isCurrent(scope)) {
          setMembers([]);
          setError(loadError instanceof Error ? loadError.message : "Members could not be loaded.");
        }
      } finally {
        if (active && currentRequest === requestID) setIsLoadingMembers(false);
      }
    };
    void Promise.resolve().then(refreshMembers);
    const channel = client.channel(`web-collab-avatars-${accountID}-${selectedID}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, () => void refreshMembers())
      .on("postgres_changes", { event: "*", schema: "public", table: "collab_users", filter: `collab_id=eq.${selectedID}` }, () => void refreshMembers())
      .subscribe();
    const onFocus = () => void refreshMembers();
    const onVisibility = () => { if (document.visibilityState === "visible") onFocus(); };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
      void client.removeChannel(channel);
    };
  }, [isResolved, memberViewerID, membershipRevision, profileImageCache, selectedID]);

  const selectedCollab = collabs.find((collab) => collab.id === selectedID) ?? null;
  const selectedInvitations = useMemo(
    () => invitations.filter((invitation) => invitation.collab_id === selectedID && invitation.status === "pending"),
    [invitations, selectedID],
  );
  const isOwner = Boolean(selectedCollab && user && selectedCollab.owner_user_id === user.id);

  if (!isConfigured) return <div className="state-layout"><div className="state-card"><div><p className="eyebrow">Local setup</p><h2>Connect Supabase to open Collabs</h2><div className="state-card-copy"><p>Add the browser-safe Supabase values to <code>Web/.env.local</code> and restart the local server.</p></div></div></div></div>;
  if (isLoading) return <div className="state-layout"><LoadingCard /></div>;
  if (!user) return <div className="auth-layout"><SignInCard /></div>;
  if (!isResolved) return <div className="auth-layout"><AccountSetupCard /></div>;
  const accountID = user.id;
  const readOnly = webAccessState !== "granted";

  async function refreshData() {
    const [nextCollabs, nextInvitations, nextAccess] = await Promise.all([loadCollabs(), loadCollabInvitations(), loadCollaborationAccess()]);
    setCollabs(nextCollabs);
    setInvitations(nextInvitations);
    setCollabAccess(nextAccess);
    setSelectedID(current => current && nextCollabs.some(collab => collab.id === current) ? current : nextCollabs[0]?.id ?? null);
    const nextIncoming = await Promise.all(
      nextInvitations
        .filter((invitation) => invitation.status === "pending" && invitation.inviter_user_id !== accountID)
        .map((invitation) => loadCollabInvitationDetails(invitation.id).catch(() => null)),
    );
    setIncoming(nextIncoming.filter((detail): detail is CollabInvitationDetails => detail !== null));
  }

  async function runAction(action: () => Promise<void>, successMessage: string) {
    if (readOnly || isBusy) return;
    setIsBusy(true);
    setError(null);
    setMessage(null);
    try {
      await action();
      profileImageCache.invalidate();
      setMessage(successMessage);
      await refreshData();
      setMembershipRevision(current => current + 1);
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "That Collab change could not be saved.");
    } finally {
      setIsBusy(false);
    }
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!createName.trim()) return;
    await runAction(async () => {
      const created = await createCollab(createName, accountID);
      setCreateName("");
      setIsCreateOpen(false);
      setIsLoadingMembers(true);
      setSelectedID(created.id);
    }, "Collab created.");
  }

  async function handleInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedID || !inviteEmail.trim()) return;
    const form = event.currentTarget;
    const origin = document.activeElement;
    const returnFocus = form.contains(origin);
    await runAction(async () => {
      await sendCollabInvitation(selectedID, inviteEmail);
      setInviteEmail("");
    }, "Invitation sent.");
    // Clearing the sent address disables its submit button. Return to the
    // address field only if focus was lost here, never after navigation/movement.
    if (returnFocus && form.isConnected && (document.activeElement === document.body || document.activeElement === origin)) {
      form.querySelector<HTMLInputElement>('input[type="email"]')?.focus();
    }
  }

  async function handleRename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedID || !renameValue.trim()) return;
    await runAction(async () => {
      await updateCollab(selectedID, renameValue);
      setIsRenaming(false);
    }, "Collab renamed.");
  }

  async function handleDelete() {
    if (!selectedCollab || !window.confirm(`Delete “${selectedCollab.name}” and its shared ToDos?`)) return;
    await runAction(async () => {
      await deleteCollab(selectedCollab.id);
      setSelectedID(null);
    }, "Collab deleted.");
  }

  async function copyInvitationLink(invitationID: string) {
    const link = `${window.location.origin}/account/collabs?invitation=${encodeURIComponent(invitationID)}`;
    try {
      await navigator.clipboard.writeText(link);
      setMessage("Invitation link copied.");
    } catch {
      setError("The invitation link could not be copied.");
    }
  }

  return (
    <section className="account-shell" aria-labelledby="collabs-title">
      <h1 className="sr-only" id="collabs-title">collabs</h1>
      <div className="account-content collabs-management">
        <div className="collabs-heading">
          <div><p className="eyebrow">account</p><h2>Collabs</h2></div>
          <button className="icon-action-button" type="button" aria-label="Create Collab" title={readOnly ? "Read-only Web access" : "Create Collab"} onClick={() => setIsCreateOpen((current) => !current)} disabled={readOnly}><Icon name="plus" size={19} /></button>
        </div>
        {isCreateOpen ? <form className="collab-create-form" onSubmit={handleCreate}><label htmlFor="collab-name">Name</label><div><input id="collab-name" value={createName} onChange={(event) => setCreateName(event.target.value)} maxLength={80} autoComplete="off" required /><button className="primary-button" type="submit" disabled={readOnly || isBusy || !createName.trim()}>Create</button></div></form> : null}
        <p className={message ? "settings-feedback" : "sr-only"} role="status" aria-atomic="true">{message}</p>
        <p className={error ? "account-issue" : "sr-only"} role="alert" aria-atomic="true">{error}</p>

        {incoming.length ? <section className="collab-panel" aria-labelledby="collab-invitations-title"><div className="collab-panel-heading"><h3 id="collab-invitations-title">Invitations</h3><span>{incoming.length}</span></div>{incoming.map((invitation) => <div className="collab-invitation-row" key={invitation.invitation_id}><span className="collab-row-icon"><Icon name="mail" size={18} /></span><span><strong>{invitation.collab_name}</strong><small>{invitation.inviter_username ? `@${invitation.inviter_username}` : invitation.inviter_display_name ?? "toDō account"}</small></span><span className="collab-row-actions"><button className="icon-action-button" type="button" disabled={readOnly || isBusy} aria-label={`Accept invitation to ${invitation.collab_name}`} title={readOnly ? "Read-only Web access" : "Accept invitation"} onClick={() => void runAction(async () => { await acceptCollabInvitation(invitation.invitation_id); setSelectedID(invitation.collab_id); }, "Invitation accepted.")}><Icon name="check" size={16} /></button><button className="icon-action-button icon-action-button-quiet" type="button" disabled={readOnly || isBusy} aria-label={`Decline invitation to ${invitation.collab_name}`} title={readOnly ? "Read-only Web access" : "Decline invitation"} onClick={() => void runAction(() => declineCollabInvitation(invitation.invitation_id).then(() => undefined), "Invitation declined.")}><Icon name="close" size={16} /></button></span></div>)}</section> : null}

        {isLoadingData ? <LoadingCard /> : collabs.length ? <>
          <div className="collab-picker" role="group" aria-label="Your Collabs">{collabs.map((collab) => <button className={collab.id === selectedID ? "collab-picker-row collab-picker-row-selected" : "collab-picker-row"} type="button" aria-pressed={collab.id === selectedID} key={collab.id} onClick={() => { if (collab.id === selectedID) return; setIsLoadingMembers(true); setSelectedID(collab.id); }}><Icon name="group" size={18} /><span><strong>{collab.name}</strong><small>{collab.owner_user_id === accountID ? "Owner" : "Member"}</small></span><Icon name="arrow-right" size={16} /></button>)}</div>
          {selectedCollab ? <section className="collab-panel" aria-labelledby="selected-collab-title"><div className="collab-panel-heading"><div><p className="eyebrow">shared list</p>{isRenaming ? <form className="collab-rename-form" onSubmit={handleRename}><input aria-label="Collab name" value={renameValue} onChange={(event) => setRenameValue(event.target.value)} maxLength={80} required /><button className="icon-action-button" type="submit" disabled={readOnly || isBusy} aria-label="Save Collab name" title={readOnly ? "Read-only Web access" : "Save name"}><Icon name="check" size={16} /></button><button className="icon-action-button icon-action-button-quiet" type="button" onClick={() => setIsRenaming(false)} aria-label="Cancel rename" title="Cancel"><Icon name="close" size={16} /></button></form> : <h3 id="selected-collab-title">{selectedCollab.name}</h3>}</div><span className="collab-header-actions">{isOwner ? <><button className="icon-action-button icon-action-button-quiet" type="button" onClick={() => { setRenameValue(selectedCollab.name); setIsRenaming(true); }} disabled={readOnly} aria-label={`Rename ${selectedCollab.name}`} title={readOnly ? "Read-only Web access" : "Rename Collab"}><Icon name="edit" size={16} /></button><button className="icon-action-button icon-action-button-danger" type="button" disabled={readOnly || isBusy} aria-label={`Delete ${selectedCollab.name}`} title={readOnly ? "Read-only Web access" : "Delete Collab"} onClick={() => void handleDelete()}><Icon name="trash" size={16} /></button></> : <button className="icon-action-button icon-action-button-danger" type="button" disabled={readOnly || isBusy} aria-label={`Leave ${selectedCollab.name}`} title={readOnly ? "Read-only Web access" : "Leave Collab"} onClick={() => void runAction(() => leaveCollab(selectedCollab.id), "You left the Collab.")}><Icon name="sign-out" size={17} /></button>}</span></div>
            <div className="collab-member-list" aria-label="Collab members">{isLoadingMembers ? <p className="account-muted">Loading members…</p> : members.map((member) => <div className="collab-member-row" key={member.user_id}><ProfileAvatar username={member.username ?? "todo-user"} ownerID={member.user_id} avatarPath={member.avatar_path} size={38} /><span><strong>{member.username ? `@${member.username}` : member.display_name ?? "toDō account"}</strong><small>{member.role === "owner" ? "Owner" : "Member"}</small></span>{isOwner && member.role !== "owner" ? <button className="icon-action-button icon-action-button-quiet" type="button" disabled={readOnly || isBusy} aria-label={`Remove ${member.username ? `@${member.username}` : "member"}`} title={readOnly ? "Read-only Web access" : "Remove member"} onClick={() => void runAction(() => removeCollabUser(selectedCollab.id, member.user_id), "Member removed.")}><Icon name="close" size={16} /></button> : null}</div>)}</div>
            {isOwner ? <form className="collab-invite-form" onSubmit={handleInvite}><label htmlFor="collab-invite-email">Invite by email</label>{collabAccess?.can_send_invitation && !readOnly ? <div><input id="collab-invite-email" type="email" value={inviteEmail} onChange={(event) => setInviteEmail(event.target.value)} placeholder="you@example.com" autoComplete="email" required /><button className="icon-action-button" type="submit" disabled={readOnly || isBusy || !inviteEmail.trim()} aria-label="Send invitation" title="Send invitation"><Icon name="arrow-up-right" size={17} /></button></div> : <p className="account-muted">{readOnly ? "Read-only Web access." : "The invitation limit for this account has been reached."}</p>}{collabAccess && !collabAccess.has_unlimited_collaboration ? <small className="collab-limit-note">{collabAccess.accepted_outgoing_count} of {collabAccess.outgoing_invitation_limit ?? 0} member slots used</small> : null}</form> : null}
            {selectedInvitations.length ? <div className="collab-pending-list"><p className="eyebrow">Pending invitations</p>{selectedInvitations.map((invitation) => <div className="collab-pending-row" key={invitation.id}><span><strong>{invitation.invitee_email}</strong><small>Pending</small></span><span className="collab-row-actions"><button className="icon-action-button icon-action-button-quiet" type="button" disabled={isBusy} aria-label={`Copy invitation link for ${invitation.invitee_email}`} title="Copy invitation link" onClick={() => void copyInvitationLink(invitation.id)}><Icon name="copy" size={16} /></button><button className="icon-action-button icon-action-button-quiet" type="button" disabled={readOnly || isBusy} aria-label={`Cancel invitation for ${invitation.invitee_email}`} title={readOnly ? "Read-only Web access" : "Cancel invitation"} onClick={() => void runAction(() => cancelCollabInvitation(invitation.id).then(() => undefined), "Invitation cancelled.")}><Icon name="close" size={16} /></button></span></div>)}</div> : null}
          </section> : null}
        </> : <section className="collab-panel collab-empty"><Icon name="group" size={24} /><h3>No Collabs yet</h3><button className="primary-button" type="button" onClick={() => setIsCreateOpen(true)} disabled={readOnly}>Create Collab</button></section>}

      </div>
    </section>
  );
}
