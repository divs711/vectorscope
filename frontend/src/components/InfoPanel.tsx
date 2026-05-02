import type { Neighbor, Point, QueryPoint, StatusMessage } from "../types";

type InfoPanelProps = {
  connectionReady: boolean;
  pointCount: number;
  status: StatusMessage | null;
  selectedPoint: Point | null;
  hoveredPoint: Point | null;
  queryPoint: QueryPoint | null;
  closestNeighbor: Neighbor | null;
};

function truncate(text: string, limit: number) {
  if (text.length <= limit) {
    return text;
  }

  return `${text.slice(0, limit).trim()}...`;
}

export function InfoPanel({
  connectionReady,
  pointCount,
  status,
  selectedPoint,
  hoveredPoint,
  queryPoint,
  closestNeighbor,
}: InfoPanelProps) {
  const focusPoint = selectedPoint ?? hoveredPoint;

  return (
    <aside className="info-panel">
      <div className="panel-block panel-intro">
        <span className={`status-pill ${connectionReady ? "connected" : "disconnected"}`}>
          {connectionReady ? "Live stream connected" : "Live stream offline"}
        </span>
        <h1>VectorScope</h1>
        <p>
          Watch document chunks settle into a 2D field, then stream nearest-neighbor
          matches back into the scene as each query resolves.
        </p>
      </div>

      <div className="panel-block">
        <div className="panel-label">Scene status</div>
        <div className="metric-row">
          <span>Indexed points</span>
          <strong>{pointCount}</strong>
        </div>
        <div className="metric-row">
          <span>Pipeline</span>
          <strong>{status?.phase ?? "idle"}</strong>
        </div>
        <p className="status-copy">{status?.message ?? "Upload a PDF to start building the map."}</p>
      </div>

      <div className="panel-block">
        <div className="panel-label">Query focus</div>
        {queryPoint ? (
          <>
            <p className="query-copy">{truncate(queryPoint.text, 180)}</p>
            {closestNeighbor ? (
              <div className="metric-row">
                <span>Top similarity</span>
                <strong>{closestNeighbor.score.toFixed(2)}</strong>
              </div>
            ) : (
              <p className="status-copy">Neighbors will stream in here as the search progresses.</p>
            )}
          </>
        ) : (
          <p className="status-copy">Submit a query to project a live search point into the field.</p>
        )}
      </div>

      <div className="panel-block">
        <div className="panel-label">Chunk preview</div>
        {focusPoint ? (
          <>
            <p className="chunk-id">{focusPoint.id}</p>
            <p className="chunk-copy">{truncate(focusPoint.text, 420)}</p>
          </>
        ) : (
          <p className="status-copy">Hover or select a point to inspect the underlying chunk text.</p>
        )}
      </div>
    </aside>
  );
}

