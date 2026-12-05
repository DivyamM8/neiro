/** Human labels and colours for audit-log actions. */
export const ACTION_LABEL: Record<string, string> = {
  "auth.signup": "signed up",
  "auth.login": "logged in",
  "auth.logout": "logged out",
  "auth.login_failed": "failed login",
  "auth.login_blocked": "login blocked:",
  "auth.password_reset": "reset password via link",
  "account.password_change": "changed password",
  "song.upload": "uploaded",
  "song.edit": "edited",
  "song.delete": "deleted",
  "playlist.create": "created playlist",
  "playlist.delete": "deleted playlist",
  "admin.settings": "changed site controls",
  "admin.member.suspend": "suspended",
  "admin.member.unsuspend": "unsuspended",
  "admin.member.signout": "signed out",
  "admin.member.remove": "removed member",
  "admin.member.reset_link": "created reset link",
  "admin.session.revoke": "revoked a session",
  "admin.lock.clear": "cleared lockout",
  "admin.invite.create": "created invite",
  "admin.invite.revoke": "revoked invite",
  "admin.playlist.delete": "deleted playlist",
  "admin.playlist.bulk_delete": "bulk-deleted playlists",
  "admin.song.bulk_delete": "bulk-deleted songs",
  "admin.song.bulk_edit": "bulk-edited songs",
  "admin.song.hide": "hid",
  "admin.song.unhide": "unhid",
  "admin.storage.cleanup": "cleaned storage",
};

export function actionTone(action: string): "ok" | "warn" | "bad" | "off" | "accent" {
  if (action === "auth.login_failed" || action === "auth.login_blocked" || action.includes("delete") || action.includes("remove") || action.endsWith(".suspend")) return "bad";
  if (action.startsWith("admin.")) return "warn";
  if (action === "song.upload" || action === "auth.signup") return "ok";
  if (action.startsWith("song.") || action.startsWith("playlist.")) return "accent";
  return "off";
}

export const actionLabel = (a: string) => ACTION_LABEL[a] ?? a;
