import { SearchX } from 'lucide-react';

/** Shown instead of a list without campaigns. The children are buttons. */
function NoCampaigns({ text, children }) {
  return (
    <div className="campaigns-empty" role="status">
      <div className="campaigns-empty-icon-wrapper">
        <SearchX className="campaigns-empty-icon" aria-hidden="true" />
      </div>
      <h2 className="campaigns-empty-title">No campaigns found</h2>
      <p className="campaigns-empty-text">{text}</p>
      <div className="flex flex-wrap justify-center gap-2">{children}</div>
    </div>
  );
}

export { NoCampaigns };
