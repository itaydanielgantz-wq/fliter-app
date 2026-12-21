// While a screen loads: the shell's shape with soft skeleton blocks, so Li sees where things will appear.
export default function Loading() {
  return (
    <div className="app-shell" aria-busy="true">
      <div className="app-menu" aria-hidden="true" />
      <div className="app-body">
        <div className="topbar" aria-hidden="true">
          <span className="skeleton" style={{ inlineSize: 180, blockSize: 24 }} />
          <span className="skeleton" style={{ inlineSize: 320, blockSize: 40 }} />
        </div>
        <main className="app-main">
          <p className="visually-hidden" role="status">
            טוען…
          </p>
          <div className="stack" aria-hidden="true">
            <span className="skeleton" style={{ inlineSize: 220, blockSize: 32 }} />
            <div className="skeleton-grid">
              {[0, 1, 2, 3].map((i) => (
                <span key={i} className="skeleton" style={{ blockSize: 140 }} />
              ))}
            </div>
            <span className="skeleton" style={{ blockSize: 280 }} />
          </div>
        </main>
      </div>
    </div>
  );
}
