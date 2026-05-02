import { FormEvent, useEffect, useMemo, useState } from "react";
import { Canvas } from "./components/Canvas";
import { Controls } from "./components/Controls";
import { InfoPanel } from "./components/InfoPanel";
import { UploadPanel } from "./components/UploadPanel";
import { useWebSocket } from "./hooks/useWebSocket";
import type {
  Neighbor,
  NeighborMessage,
  Point,
  QueryPoint,
  ServerEvent,
  StatusMessage,
} from "./types";

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:8000";

async function fetchPoints() {
  const response = await fetch(`${API_URL}/points`);
  if (!response.ok) {
    throw new Error("Failed to load points.");
  }

  const payload = (await response.json()) as { points: Point[]; documentName?: string };
  return payload;
}

export default function App() {
  const [points, setPoints] = useState<Point[]>([]);
  const [documentName, setDocumentName] = useState("");
  const [selectedPointId, setSelectedPointId] = useState<string | null>(null);
  const [hoveredPointId, setHoveredPointId] = useState<string | null>(null);
  const [queryPoint, setQueryPoint] = useState<QueryPoint | null>(null);
  const [neighbors, setNeighbors] = useState<Neighbor[]>([]);
  const [status, setStatus] = useState<StatusMessage | null>(null);
  const [queryText, setQueryText] = useState("");
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isUploading, setIsUploading] = useState(false);
  const [isQuerying, setIsQuerying] = useState(false);
  const [liveMode, setLiveMode] = useState(true);
  const [resetSignal, setResetSignal] = useState(0);

  useEffect(() => {
    fetchPoints()
      .then((payload) => {
        setPoints(payload.points);
        setDocumentName(payload.documentName ?? "");
      })
      .catch((error) => {
        console.error(error);
      });
  }, []);

  const handleSocketMessage = (message: ServerEvent) => {
    switch (message.type) {
      case "embedding":
        setPoints((current) => {
          const next = current.filter((point) => point.id !== message.id);
          next.push({ id: message.id, x: message.x, y: message.y, text: message.text });
          return next;
        });
        setUploadProgress(Math.round((message.index / message.total) * 100));
        break;
      case "points_reset":
        setPoints(message.points);
        break;
      case "query":
        setQueryPoint({
          id: message.id,
          x: message.x,
          y: message.y,
          text: message.text,
        });
        setNeighbors([]);
        setIsQuerying(true);
        break;
      case "neighbor":
        setNeighbors((current) => {
          const next = [...current.filter((neighbor) => neighbor.id !== message.id), normalizeNeighbor(message)];
          next.sort((left, right) => left.rank - right.rank);
          return next;
        });
        if (liveMode && message.rank === 1) {
          setSelectedPointId(message.id);
        }
        break;
      case "status":
        setStatus(message);
        if (message.documentName) {
          setDocumentName(message.documentName);
        }
        if (message.phase === "reset") {
          setPoints([]);
          setNeighbors([]);
          setQueryPoint(null);
          setSelectedPointId(null);
          setHoveredPointId(null);
          setUploadProgress(0);
          setIsUploading(true);
        }
        if (message.phase === "upload_started") {
          setIsUploading(true);
          setUploadProgress(0);
        }
        if (message.phase === "upload_complete" || message.phase === "upload_cancelled") {
          setIsUploading(false);
          setUploadProgress(100);
        }
        if (message.phase === "query_started") {
          setIsQuerying(true);
        }
        if (message.phase === "query_complete") {
          setIsQuerying(false);
        }
        if (message.phase === "error") {
          setIsUploading(false);
          setIsQuerying(false);
        }
        break;
      case "hello":
        break;
      default:
        break;
    }
  };

  const { isConnected } = useWebSocket({ onMessage: handleSocketMessage });

  const selectedPoint = useMemo(
    () => points.find((point) => point.id === selectedPointId) ?? null,
    [points, selectedPointId],
  );
  const hoveredPoint = useMemo(
    () => points.find((point) => point.id === hoveredPointId) ?? null,
    [hoveredPointId, points],
  );
  const closestNeighbor = neighbors[0] ?? null;

  async function handleUpload(file: File) {
    const formData = new FormData();
    formData.append("file", file);

    setDocumentName(file.name);
    setIsUploading(true);
    setUploadProgress(0);
    setNeighbors([]);
    setQueryPoint(null);
    setSelectedPointId(null);

    const response = await fetch(`${API_URL}/upload`, {
      method: "POST",
      body: formData,
    });

    if (!response.ok) {
      const payload = await response.json().catch(() => ({ detail: "Upload failed." }));
      throw new Error(payload.detail ?? "Upload failed.");
    }
  }

  async function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanQuery = queryText.trim();
    if (!cleanQuery) {
      return;
    }

    setNeighbors([]);
    setIsQuerying(true);

    const response = await fetch(`${API_URL}/query`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ text: cleanQuery, limit: 8 }),
    });

    if (!response.ok) {
      const payload = await response.json().catch(() => ({ detail: "Query failed." }));
      setIsQuerying(false);
      throw new Error(payload.detail ?? "Query failed.");
    }
  }

  return (
    <div className="app-shell">
      <div className="ambient ambient-a" />
      <div className="ambient ambient-b" />

      <header className="top-bar">
        <div className="brand-block">
          <p className="eyebrow">PDF semantic mapping</p>
          <h2>From upload to live neighborhood search</h2>
        </div>

        <form
          className="search-bar"
          onSubmit={(event) => {
            handleSearch(event).catch((error: unknown) => {
              const message = error instanceof Error ? error.message : "Query failed.";
              setStatus({ type: "status", phase: "error", message });
            });
          }}
        >
          <input
            value={queryText}
            onChange={(event) => setQueryText(event.target.value)}
            placeholder="Search the document and watch the nearest chunks light up..."
          />
          <button type="submit" disabled={isQuerying || points.length === 0}>
            {isQuerying ? "Searching..." : "Run Query"}
          </button>
        </form>

        <UploadPanel
          documentName={documentName}
          isUploading={isUploading}
          progress={uploadProgress}
          onUpload={(file) => {
            handleUpload(file).catch((error: unknown) => {
              const message = error instanceof Error ? error.message : "Upload failed.";
              setStatus({ type: "status", phase: "error", message });
              setIsUploading(false);
            });
          }}
        />
      </header>

      <main className="workspace">
        <Canvas
          points={points}
          neighbors={neighbors}
          queryPoint={queryPoint}
          selectedPointId={selectedPointId}
          liveMode={liveMode}
          resetSignal={resetSignal}
          onSelectPoint={(point) => setSelectedPointId(point?.id ?? null)}
          onHoverPoint={(point) => setHoveredPointId(point?.id ?? null)}
        />

        <InfoPanel
          connectionReady={isConnected}
          pointCount={points.length}
          status={status}
          selectedPoint={selectedPoint}
          hoveredPoint={hoveredPoint}
          queryPoint={queryPoint}
          closestNeighbor={closestNeighbor}
        />
      </main>

      <footer className="bottom-bar">
        <Controls
          liveMode={liveMode}
          onReset={() => {
            setResetSignal((current) => current + 1);
            setSelectedPointId(null);
            setHoveredPointId(null);
            setNeighbors([]);
            setQueryPoint(null);
          }}
          onToggleLiveMode={() => setLiveMode((current) => !current)}
        />
      </footer>
    </div>
  );
}

function normalizeNeighbor(message: NeighborMessage): Neighbor {
  return {
    id: message.id,
    score: message.score,
    rank: message.rank,
  };
}

