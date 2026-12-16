export function WorkspaceBrand() {
  return (
    <div className="workspace-brand">
      <span className="workspace-brand-mark" aria-hidden="true">✧</span>
      <span className="workspace-brand-name">
        Pranali
        <small>Jewellers</small>
      </span>
    </div>
  );
}

export default function Topbar({ user, title, onLogout }) {
  const name = user?.name || user?.email?.split("@")[0] || "Shop Admin";

  return (
    <header className="topbar workspace-topbar">
      <WorkspaceBrand />
      <div className="workspace-context">
        <span>Workspace</span>
        <span aria-hidden="true">/</span>
        <strong>{title}</strong>
      </div>
      <button
        type="button"
        className="workspace-profile"
        onClick={onLogout}
        title="Sign out"
        aria-label={`Sign out of ${name}`}
      >
        <span className="avatar">{String(name).slice(0, 1).toUpperCase()}</span>
        <span className="workspace-profile-name">{name}</span>
        <span className="workspace-signout" aria-hidden="true">↗</span>
      </button>
    </header>
  );
}
