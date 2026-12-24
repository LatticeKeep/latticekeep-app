"use client";

import { useState, useCallback, useMemo } from "react";
import {
  FLOW_NODES,
  FLOW_EDGES,
  ZONE_CONFIG,
  SCENARIO_PRESETS,
} from "./flow-data";
import type { FlowNode, FlowEdge, NodeStatus } from "./flow-data";
import {
  createInitialState,
  selectNode,
  startScenario,
  stepForward,
  stepBackward,
  resetScenario,
  runToEnd,
  applyLiveTrace,
} from "./flow-state";
import type { VisualizerMode, FlowState, LiveTraceInput } from "./flow-state";

const STATUS_COLORS: Record<NodeStatus, { fill: string; stroke: string; text: string }> = {
  idle: { fill: "#1e293b", stroke: "#334155", text: "#94a3b8" },
  active: { fill: "#1e3a5f", stroke: "#3b82f6", text: "#93c5fd" },
  pass: { fill: "#14532d", stroke: "#22c55e", text: "#86efac" },
  fail: { fill: "#450a0a", stroke: "#ef4444", text: "#fca5a5" },
  pending: { fill: "#451a03", stroke: "#f59e0b", text: "#fcd34d" },
};

const SVG_WIDTH = 1220;
const SVG_HEIGHT = 360;

export interface VaultFlowVisualizerProps {
  defaultMode?: VisualizerMode;
  vaultConfig?: {
    authMode: { tag: string; config: { minEd25519?: number; minMldsa?: number } };
  };
  collectedSignatures?: { signerKind: number }[];
  simulationResult?: { success: boolean; errorCode?: number };
  activeVaultId?: string;
}

export function VaultFlowVisualizer({
  defaultMode = "explorer",
  vaultConfig,
  collectedSignatures,
  simulationResult,
  activeVaultId,
}: VaultFlowVisualizerProps) {
  const [state, setState] = useState<FlowState>(() => {
    const initial = createInitialState(defaultMode);
    if (defaultMode === "live-trace" && collectedSignatures && vaultConfig) {
      return applyLiveTrace(initial, buildLiveTraceInput(vaultConfig, collectedSignatures, simulationResult));
    }
    return initial;
  });

  const [mode, setMode] = useState<VisualizerMode>(defaultMode);

  const handleModeChange = useCallback((newMode: VisualizerMode) => {
    setMode(newMode);
    let newState = createInitialState(newMode);
    if (newMode === "live-trace" && collectedSignatures && vaultConfig) {
      newState = applyLiveTrace(newState, buildLiveTraceInput(vaultConfig, collectedSignatures, simulationResult));
    }
    setState(newState);
  }, [collectedSignatures, vaultConfig, simulationResult]);

  const handleNodeClick = useCallback((nodeId: string) => {
    setState((prev) => selectNode(prev, prev.selectedNodeId === nodeId ? null : nodeId));
  }, []);

  const handleScenarioSelect = useCallback((scenarioId: string) => {
    setState((prev) => startScenario(prev, scenarioId));
  }, []);

  const handleStepForward = useCallback(() => {
    setState((prev) => stepForward(prev));
  }, []);

  const handleStepBackward = useCallback(() => {
    setState((prev) => stepBackward(prev));
  }, []);

  const handleReset = useCallback(() => {
    setState((prev) => resetScenario(prev));
  }, []);

  const handleRunAll = useCallback(() => {
    setState((prev) => runToEnd(prev));
  }, []);

  const selectedNode = useMemo(() => {
    if (!state.selectedNodeId) return null;
    return FLOW_NODES.find((n) => n.id === state.selectedNodeId) ?? null;
  }, [state.selectedNodeId]);

  const selectedNodeState = state.selectedNodeId
    ? state.nodeStates.get(state.selectedNodeId)
    : null;

  return (
    <div className="rounded-lg border border-lattice-border bg-lattice-panel overflow-hidden">
      <div className="flex items-center justify-between border-b border-lattice-border px-4 py-2">
        <h3 className="text-sm font-medium text-white">CAP-87 Vault Flow</h3>
        <div className="flex gap-1">
          {(["explorer", "live-trace", "scenario-stepper"] as const).map((m) => (
            <button
              key={m}
              onClick={() => handleModeChange(m)}
              className={`rounded px-2 py-1 text-xs transition-colors ${
                mode === m
                  ? "bg-lattice-accent text-white"
                  : "text-lattice-muted hover:text-white"
              }`}
            >
              {m === "explorer" ? "Explorer" : m === "live-trace" ? "Live Trace" : "Scenarios"}
            </button>
          ))}
        </div>
      </div>

      <div className="flex">
        <div className="flex-1 overflow-x-auto">
          <svg
            viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
            className="w-full min-w-[800px]"
            style={{ height: "auto", minHeight: 300 }}
          >
            <defs>
              <marker
                id="arrowhead"
                markerWidth="8"
                markerHeight="6"
                refX="7"
                refY="3"
                orient="auto"
              >
                <polygon points="0 0, 8 3, 0 6" fill="#475569" />
              </marker>
              <marker
                id="arrowhead-pass"
                markerWidth="8"
                markerHeight="6"
                refX="7"
                refY="3"
                orient="auto"
              >
                <polygon points="0 0, 8 3, 0 6" fill="#22c55e" />
              </marker>
              <marker
                id="arrowhead-fail"
                markerWidth="8"
                markerHeight="6"
                refX="7"
                refY="3"
                orient="auto"
              >
                <polygon points="0 0, 8 3, 0 6" fill="#ef4444" />
              </marker>
            </defs>

            {Object.entries(ZONE_CONFIG).map(([zoneId, zone]) => (
              <g key={zoneId}>
                <rect
                  x={zone.x}
                  y={5}
                  width={zone.width}
                  height={SVG_HEIGHT - 10}
                  rx={8}
                  fill="none"
                  stroke={zone.color}
                  strokeWidth={1}
                  strokeDasharray="4 4"
                  opacity={0.3}
                />
                <text
                  x={zone.x + 8}
                  y={SVG_HEIGHT - 15}
                  fill={zone.color}
                  fontSize={10}
                  opacity={0.6}
                >
                  {zone.label}
                </text>
              </g>
            ))}

            {FLOW_EDGES.map((edge) => (
              <FlowEdgeComponent
                key={`${edge.from}-${edge.to}`}
                edge={edge}
                nodes={FLOW_NODES}
                nodeStates={state.nodeStates}
              />
            ))}

            {FLOW_NODES.map((node) => {
              const nodeState = state.nodeStates.get(node.id);
              const status = nodeState?.status ?? "idle";
              const isSelected = state.selectedNodeId === node.id;
              return (
                <FlowNodeComponent
                  key={node.id}
                  node={node}
                  status={status}
                  isSelected={isSelected}
                  onClick={() => handleNodeClick(node.id)}
                  stateDescription={nodeState?.description}
                />
              );
            })}
          </svg>
        </div>

        {(mode === "explorer" || selectedNode) && (
          <div className="w-72 shrink-0 border-l border-lattice-border p-3 overflow-y-auto" style={{ maxHeight: 360 }}>
            {selectedNode ? (
              <NodeInspector
                node={selectedNode}
                status={selectedNodeState?.status ?? "idle"}
                stateDescription={selectedNodeState?.description}
                activeVaultId={activeVaultId}
              />
            ) : (
              <div className="text-xs text-lattice-muted">
                <p className="font-medium text-white">Node Inspector</p>
                <p className="mt-2">Click any node to view details.</p>
              </div>
            )}
          </div>
        )}
      </div>

      {mode === "scenario-stepper" && (
        <div className="border-t border-lattice-border px-4 py-3">
          <div className="mb-2 flex flex-wrap gap-1">
            {SCENARIO_PRESETS.map((preset) => (
              <button
                key={preset.id}
                onClick={() => handleScenarioSelect(preset.id)}
                className={`rounded px-2 py-1 text-xs transition-colors ${
                  state.activeScenarioId === preset.id
                    ? "bg-lattice-accent text-white"
                    : "bg-lattice-dark text-lattice-muted hover:text-white"
                }`}
                title={preset.description}
              >
                {preset.label}
              </button>
            ))}
          </div>

          {state.activeScenarioId && (
            <div className="flex items-center gap-2">
              <button
                onClick={handleReset}
                className="rounded bg-lattice-dark px-2 py-1 text-xs text-lattice-muted hover:text-white"
              >
                Reset
              </button>
              <button
                onClick={handleStepBackward}
                disabled={state.activeStepIndex < 0}
                className="rounded bg-lattice-dark px-2 py-1 text-xs text-lattice-muted hover:text-white disabled:opacity-30"
              >
                Back
              </button>
              <button
                onClick={handleStepForward}
                disabled={state.activeStepIndex >= state.scenarioSteps.length - 1}
                className="rounded bg-lattice-accent px-2 py-1 text-xs text-white disabled:opacity-30"
              >
                Step
              </button>
              <button
                onClick={handleRunAll}
                disabled={state.activeStepIndex >= state.scenarioSteps.length - 1}
                className="rounded bg-lattice-dark px-2 py-1 text-xs text-lattice-muted hover:text-white disabled:opacity-30"
              >
                Run All
              </button>
              <span className="ml-2 text-xs text-lattice-muted">
                Step {state.activeStepIndex + 1} / {state.scenarioSteps.length}
              </span>
              {state.activeStepIndex >= 0 && (() => {
                const currentStep = state.scenarioSteps[state.activeStepIndex];
                return currentStep ? (
                  <span className="ml-2 text-xs text-white">
                    {currentStep.description}
                  </span>
                ) : null;
              })()}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function FlowNodeComponent({
  node,
  status,
  isSelected,
  onClick,
  stateDescription,
}: {
  node: FlowNode;
  status: NodeStatus;
  isSelected: boolean;
  onClick: () => void;
  stateDescription?: string;
}) {
  const colors = STATUS_COLORS[status];
  return (
    <g
      onClick={onClick}
      style={{ cursor: "pointer" }}
      role="button"
      tabIndex={0}
    >
      <rect
        x={node.x}
        y={node.y}
        width={node.width}
        height={node.height}
        rx={6}
        fill={colors.fill}
        stroke={isSelected ? "#6366f1" : colors.stroke}
        strokeWidth={isSelected ? 2 : 1}
      />
      <text
        x={node.x + node.width / 2}
        y={node.y + (node.badge ? 16 : 20)}
        textAnchor="middle"
        fill={colors.text}
        fontSize={11}
        fontWeight={500}
      >
        {node.label}
      </text>
      {node.badge && (
        <text
          x={node.x + node.width / 2}
          y={node.y + 32}
          textAnchor="middle"
          fill="#f59e0b"
          fontSize={8}
          fontStyle="italic"
        >
          {node.badge.length > 50 ? node.badge.slice(0, 47) + "..." : node.badge}
        </text>
      )}
      {status !== "idle" && (
        <StatusBadge
          x={node.x + node.width - 10}
          y={node.y + 4}
          status={status}
        />
      )}
      {stateDescription && status !== "idle" && (
        <text
          x={node.x + node.width / 2}
          y={node.y + node.height + 12}
          textAnchor="middle"
          fill={colors.text}
          fontSize={8}
          opacity={0.8}
        >
          {stateDescription.length > 60 ? stateDescription.slice(0, 57) + "..." : stateDescription}
        </text>
      )}
    </g>
  );
}

function StatusBadge({ x, y, status }: { x: number; y: number; status: NodeStatus }) {
  const colorMap: Record<NodeStatus, string> = {
    idle: "#475569",
    active: "#3b82f6",
    pass: "#22c55e",
    fail: "#ef4444",
    pending: "#f59e0b",
  };
  return <circle cx={x} cy={y} r={4} fill={colorMap[status]} />;
}

function FlowEdgeComponent({
  edge,
  nodes,
  nodeStates,
}: {
  edge: FlowEdge;
  nodes: FlowNode[];
  nodeStates: Map<string, { status: NodeStatus }>;
}) {
  const fromNode = nodes.find((n) => n.id === edge.from);
  const toNode = nodes.find((n) => n.id === edge.to);
  if (!fromNode || !toNode) return null;

  const fromX = fromNode.x + fromNode.width;
  const fromY = fromNode.y + fromNode.height / 2;
  const toX = toNode.x;
  const toY = toNode.y + toNode.height / 2;

  const toStatus = nodeStates.get(edge.to)?.status ?? "idle";
  const isActive = toStatus !== "idle";
  const isFail = toStatus === "fail";
  const isPass = toStatus === "pass";

  const markerEnd = isFail
    ? "url(#arrowhead-fail)"
    : isPass
      ? "url(#arrowhead-pass)"
      : "url(#arrowhead)";

  const strokeColor = isFail ? "#ef4444" : isPass ? "#22c55e" : "#475569";

  const midX = (fromX + toX) / 2;

  return (
    <g>
      <path
        d={`M ${fromX} ${fromY} C ${midX} ${fromY}, ${midX} ${toY}, ${toX} ${toY}`}
        fill="none"
        stroke={strokeColor}
        strokeWidth={1.5}
        markerEnd={markerEnd}
        className={isActive && !isFail ? "flow-animated" : ""}
        opacity={isActive ? 1 : 0.4}
      />
      {edge.label && (
        <text
          x={midX}
          y={Math.min(fromY, toY) - 4}
          textAnchor="middle"
          fill="#64748b"
          fontSize={8}
        >
          {edge.label}
        </text>
      )}
    </g>
  );
}

function NodeInspector({
  node,
  status,
  stateDescription,
  activeVaultId,
}: {
  node: FlowNode;
  status: NodeStatus;
  stateDescription?: string;
  activeVaultId?: string;
}) {
  const stellarExpertBase = "https://stellar.expert/explorer/testnet/contract";

  return (
    <div className="space-y-3 text-xs">
      <div>
        <p className="font-medium text-white">{node.label}</p>
        <p className="mt-1 text-lattice-muted">{node.description}</p>
      </div>

      <div>
        <p className="text-lattice-muted">
          <span className="text-white">Repo:</span> {node.repo}
        </p>
        <p className="text-lattice-muted">
          <span className="text-white">Crypto Role:</span> {node.cryptoRole}
        </p>
        <p className="text-lattice-muted">
          <span className="text-white">Storage/TTL:</span> {node.storageTtlNotes}
        </p>
      </div>

      {status !== "idle" && (
        <div>
          <p className="text-white">Status: <StatusLabel status={status} /></p>
          {stateDescription && (
            <p className="mt-1 text-lattice-muted">{stateDescription}</p>
          )}
        </div>
      )}

      {node.stellarExpertLinks && node.stellarExpertLinks.length > 0 && (
        <div>
          <p className="text-white">StellarExpert Links:</p>
          {node.stellarExpertLinks.map((link) => (
            <a
              key={link.contractId}
              href={`${stellarExpertBase}/${link.contractId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 block truncate text-lattice-accent hover:underline"
            >
              {link.label}: {link.contractId.slice(0, 8)}...
            </a>
          ))}
        </div>
      )}

      {activeVaultId && (
        <div>
          <a
            href={`${stellarExpertBase}/${activeVaultId}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-lattice-accent hover:underline"
          >
            Active Vault: {activeVaultId.slice(0, 8)}...
          </a>
        </div>
      )}
    </div>
  );
}

function StatusLabel({ status }: { status: NodeStatus }) {
  const colorMap: Record<NodeStatus, string> = {
    idle: "text-lattice-muted",
    active: "text-blue-400",
    pass: "text-lattice-success",
    fail: "text-lattice-danger",
    pending: "text-lattice-warning",
  };
  return <span className={colorMap[status]}>{status}</span>;
}

function buildLiveTraceInput(
  config: NonNullable<VaultFlowVisualizerProps["vaultConfig"]>,
  signatures: NonNullable<VaultFlowVisualizerProps["collectedSignatures"]>,
  simResult?: VaultFlowVisualizerProps["simulationResult"],
): LiveTraceInput {
  const ed25519Count = signatures.filter((s) => s.signerKind === 0).length;
  const mldsaCount = signatures.filter((s) => s.signerKind > 0).length;
  return {
    collectedEd25519: ed25519Count,
    collectedMlDsa: mldsaCount,
    requiredEd25519: config.authMode.config.minEd25519 ?? 0,
    requiredMlDsa: config.authMode.config.minMldsa ?? 1,
    simulationSuccess: simResult?.success,
    errorCode: simResult?.errorCode,
  };
}
