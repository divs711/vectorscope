export type Point = {
  id: string;
  x: number;
  y: number;
  text: string;
};

export type QueryPoint = {
  id: string;
  x: number;
  y: number;
  text: string;
};

export type Neighbor = {
  id: string;
  score: number;
  rank: number;
};

export type StatusMessage = {
  type: "status";
  phase: string;
  message: string;
  documentName?: string;
  total?: number;
  limit?: number;
};

export type EmbeddingMessage = Point & {
  type: "embedding";
  index: number;
  total: number;
};

export type PointsResetMessage = {
  type: "points_reset";
  points: Point[];
};

export type QueryMessage = QueryPoint & {
  type: "query";
};

export type NeighborMessage = Neighbor & {
  type: "neighbor";
};

export type HelloMessage = {
  type: "hello";
  message: string;
};

export type ServerEvent =
  | EmbeddingMessage
  | PointsResetMessage
  | QueryMessage
  | NeighborMessage
  | StatusMessage
  | HelloMessage;

