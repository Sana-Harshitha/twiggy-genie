// Why this file exists: let a signed-in user manage saved food, location, and account settings.
import type { DietType, UserProfile } from "../types";
import { SUPPORTED_CITIES } from "../locations";

interface Props {
  profile: UserProfile;
  allergenInput: string;
  hasToken: boolean;
  accountEmail: string;
  accountBusy: boolean;
  profileBusy: boolean;
  mockMode: boolean;
  onProfileChange: (next: UserProfile) => void;
  onSaveProfile: () => void;
  onAllergenInputChange: (val: string) => void;
  onToggleMock: (enabled: boolean) => void;
  onResetChat: () => void;
  onSignOut: () => void;
  onDeleteAccount: () => void;
}

export function ProfileBar({
  profile,
  allergenInput,
  hasToken,
  accountEmail,
  accountBusy,
  profileBusy,
  mockMode,
  onProfileChange,
  onSaveProfile,
  onAllergenInputChange,
  onToggleMock,
  onResetChat,
  onSignOut,
  onDeleteAccount,
}: Props) {
  const allergens = allergenInput
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  return (
    <aside className="panel">
      <div className="panel-header">
        <div>
          <strong>Profile & Guardrails</strong>
          <div style={{ fontSize: 12, color: "var(--ink-muted)" }}>
            {mockMode ? "Mock SSE Mode" : hasToken ? "Your account is ready" : "Sign in to chat"}
          </div>
        </div>
        <span className="badge-ok">{profile.diet.toUpperCase()}</span>
      </div>

      <div className="panel-body">
        <div className="profile-account">
          <span className="account-avatar">{accountEmail.slice(0, 1).toUpperCase() || "G"}</span>
          <span><strong>Signed in</strong><small>{accountEmail}</small></span>
        </div>
        <div className="field">
          <label htmlFor="diet">Diet</label>
          <select
            id="diet"
            value={profile.diet}
            onChange={(e) => onProfileChange({ ...profile, diet: e.target.value as DietType })}
          >
            <option value="veg">Vegetarian</option>
            <option value="jain">Jain</option>
            <option value="eggetarian">Eggetarian</option>
            <option value="nonveg">Non-Vegetarian</option>
          </select>
        </div>

        <div className="field">
          <label htmlFor="city">City</label>
          <select
            id="city"
            value={profile.city}
            onChange={(e) => onProfileChange({ ...profile, city: e.target.value })}
          >
            {SUPPORTED_CITIES.map((city) => <option key={city} value={city}>{city}</option>)}
          </select>
        </div>

        <div className="field">
          <label htmlFor="budget">Budget (INR)</label>
          <input
            id="budget"
            type="number"
            min={50}
            step={50}
            value={profile.budget}
            onChange={(e) =>
              onProfileChange({ ...profile, budget: Math.max(0, Number(e.target.value) || 0) })
            }
          />
        </div>

        <div className="field">
          <label htmlFor="allergens">Allergens (comma-separated)</label>
          <input
            id="allergens"
            value={allergenInput}
            onChange={(e) => onAllergenInputChange(e.target.value)}
            placeholder="peanut, shellfish, dairy"
          />
          {allergens.length > 0 && (
            <div className="chip-row">
              {allergens.map((a) => (
                <span key={a} className="chip">
                  No {a}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="field">
          <label htmlFor="address">Delivery Address</label>
          <input
            id="address"
            value={profile.delivery_address}
            onChange={(e) => onProfileChange({ ...profile, delivery_address: e.target.value })}
          />
        </div>

        {(import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEBUG_UI === "true") && (
          <label className="field" style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <input
              type="checkbox"
              checked={mockMode}
              onChange={(e) => onToggleMock(e.target.checked)}
            />
            <span>Use Mock SSE (for 429 quota testing)</span>
          </label>
        )}

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="btn primary" onClick={onSaveProfile} disabled={profileBusy || accountBusy}>
            {profileBusy ? "Saving..." : "Save preferences"}
          </button>
          <button type="button" className="btn" onClick={onResetChat}>
            Clear Chat
          </button>
        </div>
        <div className="account-actions">
          <button type="button" className="btn" onClick={onSignOut} disabled={accountBusy}>
            Sign out
          </button>
          <button type="button" className="text-button danger-text" onClick={onDeleteAccount} disabled={accountBusy}>
            Delete account
          </button>
        </div>
      </div>
    </aside>
  );
}