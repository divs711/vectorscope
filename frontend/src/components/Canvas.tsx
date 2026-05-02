import { useEffect, useMemo, useRef, useState } from "react";
import * as d3 from "d3";
import type { Neighbor, Point, QueryPoint } from "../types";

type HoverState = {
  point: Point;
  x: number;
  y: number;
};

type CanvasProps = {
  points: Point[];
  neighbors: Neighbor[];
  queryPoint: QueryPoint | null;
  selectedPointId: string | null;
  liveMode: boolean;
  resetSignal: number;
  onSelectPoint: (point: Point | null) => void;
  onHoverPoint: (point: Point | null) => void;
};

function clampDomain(min: number, max: number) {
  if (min === max) {
    return [min - 1, max + 1] as const;
  }

  return [min, max] as const;
}

export function Canvas({
  points,
  neighbors,
  queryPoint,
  selectedPointId,
  liveMode,
  resetSignal,
  onSelectPoint,
  onHoverPoint,
}: CanvasProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const zoomBehaviorRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const [size, setSize] = useState({ width: 800, height: 520 });
  const [hoverState, setHoverState] = useState<HoverState | null>(null);

  const neighborsById = useMemo(
    () => new Map(neighbors.map((neighbor) => [neighbor.id, neighbor])),
    [neighbors],
  );
  const pointsById = useMemo(() => new Map(points.map((point) => [point.id, point])), [points]);

  useEffect(() => {
    const node = wrapperRef.current;
    if (!node) {
      return;
    }

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) {
        return;
      }

      const { width } = entry.contentRect;
      const nextWidth = Math.max(320, width);
      const nextHeight = Math.max(360, Math.min(720, Math.round(nextWidth * 0.62)));

      setSize({
        width: nextWidth,
        height: nextHeight,
      });
    });

    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const svgNode = svgRef.current;
    if (!svgNode || !zoomBehaviorRef.current) {
      return;
    }

    d3.select(svgNode)
      .transition()
      .duration(450)
      .call(zoomBehaviorRef.current.transform, d3.zoomIdentity);
  }, [resetSignal]);

  useEffect(() => {
    const svgNode = svgRef.current;
    if (!svgNode) {
      return;
    }

    const svg = d3.select(svgNode);
    svg.attr("viewBox", `0 0 ${size.width} ${size.height}`);

    const scene = svg.selectAll<SVGGElement, null>("g.scene").data([null]).join("g").attr("class", "scene");
    if (!zoomBehaviorRef.current) {
      const zoomBehavior = d3
        .zoom<SVGSVGElement, unknown>()
        .scaleExtent([0.85, 6])
        .on("zoom", (event) => {
          scene.attr("transform", event.transform.toString());
        });

      zoomBehaviorRef.current = zoomBehavior;
      svg.call(zoomBehavior);
    }

    const background = scene.selectAll<SVGGElement, null>("g.background").data([null]).join("g").attr("class", "background");
    const linksLayer = scene.selectAll<SVGGElement, null>("g.links").data([null]).join("g").attr("class", "links");
    const pointsLayer = scene.selectAll<SVGGElement, null>("g.points").data([null]).join("g").attr("class", "points");
    const queryLayer = scene.selectAll<SVGGElement, null>("g.query").data([null]).join("g").attr("class", "query");

    const plotted = queryPoint ? [...points, queryPoint] : points;
    const xExtent = d3.extent(plotted, (point) => point.x);
    const yExtent = d3.extent(plotted, (point) => point.y);
    const [minX, maxX] = clampDomain(xExtent[0] ?? -1, xExtent[1] ?? 1);
    const [minY, maxY] = clampDomain(yExtent[0] ?? -1, yExtent[1] ?? 1);

    const padding = 58;
    const xScale = d3.scaleLinear().domain([minX, maxX]).range([padding, size.width - padding]);
    const yScale = d3.scaleLinear().domain([minY, maxY]).range([size.height - padding, padding]);

    const motion = liveMode ? 340 : 0;
    const gridLines = 6;
    const verticalTicks = d3.range(gridLines).map((index) => padding + ((size.width - padding * 2) / (gridLines - 1)) * index);
    const horizontalTicks = d3.range(gridLines).map(
      (index) => padding + ((size.height - padding * 2) / (gridLines - 1)) * index,
    );

    background
      .selectAll("line.vertical-grid")
      .data(verticalTicks)
      .join("line")
      .attr("class", "vertical-grid")
      .attr("x1", (value) => value)
      .attr("x2", (value) => value)
      .attr("y1", padding)
      .attr("y2", size.height - padding)
      .attr("stroke", "rgba(31, 62, 60, 0.08)")
      .attr("stroke-width", 1);

    background
      .selectAll("line.horizontal-grid")
      .data(horizontalTicks)
      .join("line")
      .attr("class", "horizontal-grid")
      .attr("x1", padding)
      .attr("x2", size.width - padding)
      .attr("y1", (value) => value)
      .attr("y2", (value) => value)
      .attr("stroke", "rgba(31, 62, 60, 0.08)")
      .attr("stroke-width", 1);

    const linkData = queryPoint
      ? neighbors
          .map((neighbor) => {
            const target = pointsById.get(neighbor.id);
            if (!target) {
              return null;
            }

            return {
              ...neighbor,
              target,
            };
          })
          .filter((item): item is { id: string; score: number; rank: number; target: Point } => Boolean(item))
      : [];

    linksLayer
      .selectAll<SVGLineElement, (typeof linkData)[number]>("line.connection")
      .data(linkData, (datum) => datum.id)
      .join(
        (enter) =>
          enter
            .append("line")
            .attr("class", "connection")
            .attr("x1", xScale(queryPoint?.x ?? 0))
            .attr("y1", yScale(queryPoint?.y ?? 0))
            .attr("x2", xScale(queryPoint?.x ?? 0))
            .attr("y2", yScale(queryPoint?.y ?? 0))
            .attr("stroke", "rgba(224, 97, 67, 0.5)")
            .attr("stroke-width", (datum) => Math.max(1.4, 4 - datum.rank * 0.45))
            .attr("stroke-linecap", "round")
            .call((selection) =>
              selection
                .transition()
                .duration(motion + 160)
                .attr("x2", (datum) => xScale(datum.target.x))
                .attr("y2", (datum) => yScale(datum.target.y)),
            ),
        (update) =>
          update.call((selection) =>
            selection
              .transition()
              .duration(motion)
              .attr("x1", xScale(queryPoint?.x ?? 0))
              .attr("y1", yScale(queryPoint?.y ?? 0))
              .attr("x2", (datum) => xScale(datum.target.x))
              .attr("y2", (datum) => yScale(datum.target.y)),
          ),
        (exit) => exit.transition().duration(motion).style("opacity", 0).remove(),
      );

    pointsLayer
      .selectAll<SVGCircleElement, Point>("circle.point")
      .data(points, (datum) => datum.id)
      .join(
        (enter) =>
          enter
            .append("circle")
            .attr("class", "point")
            .attr("cx", (datum) => xScale(datum.x))
            .attr("cy", (datum) => yScale(datum.y))
            .attr("r", 0)
            .attr("fill", (datum) => (neighborsById.has(datum.id) ? "#e06143" : "#1f6a68"))
            .attr("stroke", "#f4efe3")
            .attr("stroke-width", 1.5)
            .style("cursor", "pointer")
            .on("mouseenter", (event, datum) => {
              const bounds = wrapperRef.current?.getBoundingClientRect();
              setHoverState({
                point: datum,
                x: event.clientX - (bounds?.left ?? 0),
                y: event.clientY - (bounds?.top ?? 0),
              });
              onHoverPoint(datum);
            })
            .on("mousemove", (event, datum) => {
              const bounds = wrapperRef.current?.getBoundingClientRect();
              setHoverState({
                point: datum,
                x: event.clientX - (bounds?.left ?? 0),
                y: event.clientY - (bounds?.top ?? 0),
              });
            })
            .on("mouseleave", () => {
              setHoverState(null);
              onHoverPoint(null);
            })
            .on("click", (_, datum) => {
              onSelectPoint(datum);
            })
            .call((selection) =>
              selection.transition().duration(motion + 140).attr("r", (datum) => {
                if (datum.id === selectedPointId) {
                  return 8.5;
                }
                if (neighborsById.has(datum.id)) {
                  return 6.5;
                }
                return 4.5;
              }),
            ),
        (update) =>
          update.call((selection) =>
            selection
              .transition()
              .duration(motion)
              .attr("cx", (datum) => xScale(datum.x))
              .attr("cy", (datum) => yScale(datum.y))
              .attr("r", (datum) => {
                if (datum.id === selectedPointId) {
                  return 8.5;
                }
                if (neighborsById.has(datum.id)) {
                  return 6.5;
                }
                return 4.5;
              })
              .attr("fill", (datum) => {
                if (datum.id === selectedPointId) {
                  return "#111827";
                }
                if (neighborsById.has(datum.id)) {
                  return "#e06143";
                }
                return "#1f6a68";
              })
              .attr("opacity", (datum) => (neighborsById.size > 0 && !neighborsById.has(datum.id) ? 0.72 : 0.94)),
          ),
        (exit) => exit.transition().duration(motion).attr("r", 0).style("opacity", 0).remove(),
      );

    queryLayer
      .selectAll<SVGCircleElement, QueryPoint>("circle.query-point")
      .data(queryPoint ? [queryPoint] : [], (datum) => datum.id)
      .join(
        (enter) =>
          enter
            .append("circle")
            .attr("class", "query-point")
            .attr("cx", (datum) => xScale(datum.x))
            .attr("cy", (datum) => yScale(datum.y))
            .attr("r", 0)
            .attr("fill", "#f4efe3")
            .attr("stroke", "#111827")
            .attr("stroke-width", 2.5)
            .call((selection) => selection.transition().duration(motion + 180).attr("r", 10)),
        (update) =>
          update.call((selection) =>
            selection
              .transition()
              .duration(motion)
              .attr("cx", (datum) => xScale(datum.x))
              .attr("cy", (datum) => yScale(datum.y))
              .attr("r", 10),
          ),
        (exit) => exit.transition().duration(motion).attr("r", 0).style("opacity", 0).remove(),
      );
  }, [liveMode, neighbors, neighborsById, onHoverPoint, onSelectPoint, points, pointsById, queryPoint, resetSignal, selectedPointId, size.height, size.width]);

  return (
    <div className="canvas-shell" ref={wrapperRef}>
      <div className="canvas-header">
        <span>Embedding Field</span>
        <span>{points.length} visible chunks</span>
      </div>
      <svg
        ref={svgRef}
        className="viz-canvas"
        style={{ height: `${size.height}px` }}
      />
      {hoverState ? (
        <div
          className="hover-card"
          style={{
            left: Math.min(hoverState.x + 16, size.width - 260),
            top: Math.max(12, hoverState.y - 12),
          }}
        >
          <strong>{hoverState.point.id}</strong>
          <p>{hoverState.point.text.slice(0, 180)}...</p>
        </div>
      ) : null}
    </div>
  );
}
