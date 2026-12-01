export function SkeletonBlock({ width = "100%", height = "14px", radius = "6px", style = {} }) {
  return (
    <span
      className="e-skeleton"
      aria-hidden="true"
      style={{
        width,
        height,
        borderRadius: radius,
        ...style,
      }}
    />
  );
}

export function TableSkeleton({ rows = 6, cols = 6 }) {
  return Array.from({ length: rows }).map((_, rowIdx) => (
    <tr key={`sk-row-${rowIdx}`} className="e-skeleton-row" aria-hidden="true">
      {Array.from({ length: cols }).map((__, colIdx) => {
        const width = colIdx === 0 ? "58%" : colIdx === cols - 1 ? "72%" : "82%";
        return (
          <td key={`sk-cell-${rowIdx}-${colIdx}`}>
            <SkeletonBlock width={width} height="13px" />
          </td>
        );
      })}
    </tr>
  ));
}

export function StatCardsSkeleton({ count = 4 }) {
  return Array.from({ length: count }).map((_, idx) => (
    <div className="e-stat" key={`sk-stat-${idx}`} aria-hidden="true">
      <div className="e-stat-top">
        <SkeletonBlock width="56px" height="28px" radius="8px" />
      </div>
      <SkeletonBlock width="70%" height="13px" style={{ marginTop: "8px" }} />
      <SkeletonBlock width="50%" height="11px" style={{ marginTop: "6px" }} />
    </div>
  ));
}

export function ProfileSkeleton() {
  return (
    <div className="e-detail-grid" aria-hidden="true">
      <section className="e-card">
        <SkeletonBlock width="140px" height="16px" style={{ marginBottom: "14px" }} />
        <div style={{ display: "flex", alignItems: "center", gap: "14px", marginBottom: "16px" }}>
          <SkeletonBlock width="46px" height="46px" radius="50%" />
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: "8px" }}>
            <SkeletonBlock width="180px" height="16px" />
            <SkeletonBlock width="120px" height="18px" radius="999px" />
          </div>
        </div>
        <div className="e-dl">
          <SkeletonBlock width="100%" height="14px" />
          <SkeletonBlock width="90%" height="14px" />
          <SkeletonBlock width="95%" height="14px" />
        </div>
      </section>

      <section className="e-card">
        <SkeletonBlock width="170px" height="16px" style={{ marginBottom: "14px" }} />
        <div className="e-dl">
          <SkeletonBlock width="100%" height="14px" />
          <SkeletonBlock width="85%" height="14px" />
          <SkeletonBlock width="90%" height="14px" />
          <SkeletonBlock width="80%" height="14px" />
          <SkeletonBlock width="88%" height="14px" />
        </div>
      </section>
    </div>
  );
}

export function DetailSkeleton({ tabs = 0, rowsPerCard = 5 }) {
  return (
    <div className="e-page" aria-hidden="true">
      <SkeletonBlock width="150px" height="14px" style={{ marginBottom: "16px" }} />

      <div className="e-head-row" style={{ marginBottom: "18px" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          <SkeletonBlock width="240px" height="28px" radius="8px" />
          <SkeletonBlock width="300px" height="14px" />
        </div>
        <div style={{ display: "flex", gap: "8px" }}>
          <SkeletonBlock width="110px" height="36px" radius="8px" />
        </div>
      </div>

      {tabs > 0 && (
        <div style={{ display: "flex", gap: "8px", marginBottom: "16px", flexWrap: "wrap" }}>
          {Array.from({ length: tabs }).map((_, idx) => (
            <SkeletonBlock key={`sk-tab-${idx}`} width="130px" height="34px" radius="8px" />
          ))}
        </div>
      )}

      <div className="e-detail-grid">
        {[0, 1].map((cardIdx) => (
          <section className="e-card" key={`sk-detail-card-${cardIdx}`}>
            <SkeletonBlock width="160px" height="16px" style={{ marginBottom: "16px" }} />
            <div className="e-dl">
              {Array.from({ length: rowsPerCard }).map((_, rIdx) => (
                <div className="e-dl-row" key={`sk-dl-${cardIdx}-${rIdx}`}>
                  <SkeletonBlock width="36%" height="13px" />
                  <SkeletonBlock width="48%" height="13px" />
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

export function FormSkeleton({ cards = 2, fieldsPerCard = 4 }) {
  return (
    <div className="e-page" aria-hidden="true">
      <SkeletonBlock width="150px" height="14px" style={{ marginBottom: "16px" }} />

      <div className="e-head-row" style={{ marginBottom: "18px" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          <SkeletonBlock width="220px" height="28px" radius="8px" />
          <SkeletonBlock width="280px" height="14px" />
        </div>
      </div>

      <div className="e-form-stack">
        {Array.from({ length: cards }).map((_, cardIdx) => (
          <section className="e-card" key={`sk-form-card-${cardIdx}`}>
            <SkeletonBlock width="180px" height="16px" style={{ marginBottom: "16px" }} />
            <div className="e-form-grid">
              {Array.from({ length: fieldsPerCard }).map((_, fIdx) => (
                <div className="e-field" key={`sk-field-${cardIdx}-${fIdx}`}>
                  <SkeletonBlock width="110px" height="12px" style={{ marginBottom: "6px" }} />
                  <SkeletonBlock width="100%" height="38px" radius="8px" />
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
