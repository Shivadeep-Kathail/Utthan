/**
 * A section of the profile page. Below 960px its name is only read out, because
 * the picker above already shows it.
 */
function SettingsSection({ title, description, children }) {
  return (
    // From 960px on, its name is as high as the first row of the menu
    <div className="min-[60rem]:pt-3">
      <h2 className="text-xl font-semibold max-[60rem]:sr-only">{title}</h2>
      <p className="text-sm text-muted-foreground min-[60rem]:mt-1">{description}</p>
      <div className="mt-6">{children}</div>
    </div>
  );
}

export { SettingsSection };
