import type { NodeStatus, ScenarioStep } from "./flow-data";
import { FLOW_NODES, SCENARIO_PRESETS, ERROR_CODE_TO_GATE, ERROR_CODE_NAMES } from "./flow-data";

export type VisualizerMode = "explorer" | "live-trace" | "scenario-stepper";

export interface NodeState {
  nodeId: string;
  status: NodeStatus;
  description?: string;
}

export interface FlowState {
  mode: VisualizerMode;
  selectedNodeId: string | null;
  nodeStates: Map<string, NodeState>;
  activeScenarioId: string | null;
  activeStepIndex: number;
  scenarioSteps: ScenarioStep[];
}

export function createInitialState(mode: VisualizerMode): FlowState {
  const nodeStates = new Map<string, NodeState>();
  for (const node of FLOW_NODES) {
    nodeStates.set(node.id, { nodeId: node.id, status: "idle" });
  }
  return {
    mode,
    selectedNodeId: null,
    nodeStates,
    activeScenarioId: null,
    activeStepIndex: -1,
    scenarioSteps: [],
  };
}

export function selectNode(state: FlowState, nodeId: string | null): FlowState {
  return { ...state, selectedNodeId: nodeId };
}

export function startScenario(state: FlowState, scenarioId: string): FlowState {
  const preset = SCENARIO_PRESETS.find((p) => p.id === scenarioId);
  if (!preset) return state;

  const nodeStates = new Map<string, NodeState>();
  for (const node of FLOW_NODES) {
    nodeStates.set(node.id, { nodeId: node.id, status: "idle" });
  }

  return {
    ...state,
    activeScenarioId: scenarioId,
    activeStepIndex: -1,
    scenarioSteps: preset.steps,
    nodeStates,
  };
}

export function stepForward(state: FlowState): FlowState {
  const nextIndex = state.activeStepIndex + 1;
  if (nextIndex >= state.scenarioSteps.length) return state;

  const step = state.scenarioSteps[nextIndex];
  if (!step) return state;

  const nodeStates = new Map(state.nodeStates);
  nodeStates.set(step.activeNodeId, {
    nodeId: step.activeNodeId,
    status: step.status,
    description: step.description,
  });

  return {
    ...state,
    activeStepIndex: nextIndex,
    nodeStates,
    selectedNodeId: step.activeNodeId,
  };
}

export function stepBackward(state: FlowState): FlowState {
  if (state.activeStepIndex < 0) return state;

  const currentStep = state.scenarioSteps[state.activeStepIndex];
  if (!currentStep) return state;

  const nodeStates = new Map(state.nodeStates);
  nodeStates.set(currentStep.activeNodeId, {
    nodeId: currentStep.activeNodeId,
    status: "idle",
  });

  return {
    ...state,
    activeStepIndex: state.activeStepIndex - 1,
    nodeStates,
    selectedNodeId:
      state.activeStepIndex > 0
        ? state.scenarioSteps[state.activeStepIndex - 1]?.activeNodeId ?? null
        : null,
  };
}

export function resetScenario(state: FlowState): FlowState {
  const nodeStates = new Map<string, NodeState>();
  for (const node of FLOW_NODES) {
    nodeStates.set(node.id, { nodeId: node.id, status: "idle" });
  }
  return {
    ...state,
    activeStepIndex: -1,
    nodeStates,
    selectedNodeId: null,
  };
}

export function runToEnd(state: FlowState): FlowState {
  let current = state;
  while (current.activeStepIndex < current.scenarioSteps.length - 1) {
    current = stepForward(current);
  }
  return current;
}

export interface LiveTraceInput {
  collectedEd25519: number;
  collectedMlDsa: number;
  requiredEd25519: number;
  requiredMlDsa: number;
  simulationSuccess?: boolean;
  errorCode?: number;
}

export function applyLiveTrace(state: FlowState, input: LiveTraceInput): FlowState {
  const nodeStates = new Map<string, NodeState>();
  for (const node of FLOW_NODES) {
    nodeStates.set(node.id, { nodeId: node.id, status: "idle" });
  }

  if (input.collectedEd25519 > 0) {
    nodeStates.set("ed25519-signer", { nodeId: "ed25519-signer", status: "pass" });
  }
  if (input.collectedMlDsa > 0) {
    nodeStates.set("mldsa-signer", { nodeId: "mldsa-signer", status: "pass" });
  }

  if (input.collectedEd25519 > 0 || input.collectedMlDsa > 0) {
    nodeStates.set("sdk-builder", { nodeId: "sdk-builder", status: "active" });
    nodeStates.set("soroban-host", { nodeId: "soroban-host", status: "active" });
    nodeStates.set("check-auth", { nodeId: "check-auth", status: "active" });
  }

  if (input.errorCode !== undefined) {
    const failGate = mapErrorCodeToGate(input.errorCode);
    if (failGate) {
      nodeStates.set(failGate, {
        nodeId: failGate,
        status: "fail",
        description: `Error ${input.errorCode}: ${mapErrorCodeToName(input.errorCode)}`,
      });
      nodeStates.set("outcome-reject", { nodeId: "outcome-reject", status: "fail" });
    }
  } else if (input.simulationSuccess === true) {
    nodeStates.set("cap87-verifier", { nodeId: "cap87-verifier", status: "pass" });
    nodeStates.set("quorum-gate", { nodeId: "quorum-gate", status: "pass" });
    nodeStates.set("policy-gate", { nodeId: "policy-gate", status: "pass" });
    nodeStates.set("outcome-pass", { nodeId: "outcome-pass", status: "pass" });
  } else {
    const edMet = input.collectedEd25519 >= input.requiredEd25519;
    const pqMet = input.collectedMlDsa >= input.requiredMlDsa;

    if (input.collectedMlDsa > 0) {
      nodeStates.set("cap87-verifier", {
        nodeId: "cap87-verifier",
        status: "pending",
      });
    }

    nodeStates.set("quorum-gate", {
      nodeId: "quorum-gate",
      status: edMet && pqMet ? "pass" : "pending",
      description: `Ed25519: ${input.collectedEd25519}/${input.requiredEd25519}, ML-DSA: ${input.collectedMlDsa}/${input.requiredMlDsa}`,
    });

    if (edMet && pqMet) {
      nodeStates.set("policy-gate", { nodeId: "policy-gate", status: "pending" });
    }
  }

  return { ...state, nodeStates };
}

export function mapErrorCodeToGate(code: number): string | undefined {
  return ERROR_CODE_TO_GATE[code];
}

export function mapErrorCodeToName(code: number): string {
  return ERROR_CODE_NAMES[code] ?? "UnknownError";
}
