import { SettingsPage } from "../pages/Settings.tsx";
import { PageHeader } from "./ui.tsx";

export function AdminAccount() {
  return (
    <>
      <PageHeader title="My account" sub="Your admin name and password." />
      <div className="max-w-2xl"><SettingsPage admin /></div>
    </>
  );
}
