export type WebRelease = {
  version: string;
  latest?: boolean;
  notes: string[];
};

export const webReleases: WebRelease[] = [
  {
    version: "3.1 Web",
    latest: true,
    notes: [
      "Built the browser-native toDō Web foundation with TypeScript, Vinext, responsive routes, and Cloudflare Worker delivery.",
      "Added Apple and Google sign-in, username resolution, returning sessions, account-mismatch protection, and toDō+ access gating.",
      "Added ToDo creation and editing with notes, due dates, reminder intent, recurrence, Tags, NanoDos, and basic Collab assignment.",
      "Added completion, reopening, archive, trash, restore, permanent deletion, JSON export, reset, and account-deletion controls.",
      "Added Account/Profile, Settings subviews, onboarding, Web Push registration controls, and private calendar-feed controls.",
      "Added read-only entitlement grace, paused access handling, and realtime invalidation with authoritative refetching.",
      "Added Collab membership management with invitations, protected invitation links, member removal, leaving, rename, deletion, and account limits.",
      "Added the native-app-to-Web authentication handoff route and one-time Supabase exchange contract.",
    ],
  },
];

export const webReleasePreview = webReleases[0].notes;
