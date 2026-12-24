import { describe, it, expect } from "vitest";
import {
  createInitialState,
  selectNode,
  startScenario,
  stepForward,
  stepBackward,
  resetScenario,
  runToEnd,
  applyLiveTrace,
  mapErrorCodeToGate,
  mapErrorCodeToName,
} from "@/components/visualizer/flow-state";
import { FLOW_NODES, SCENARIO_PRESETS } from "@/components/visualizer/flow-data";

describe("flow-state", () => {
  describe("createInitialState", () => {
    it("creates state with all nodes idle", () => {
      const state = createInitialState("explorer");
      expect(state.mode).toBe("explorer");
      expect(state.selectedNodeId).toBeNull();
      expect(state.nodeStates.size).toBe(FLOW_NODES.length);
      for (const [, ns] of state.nodeStates) {
        expect(ns.status).toBe("idle");
      }
    });
  });

  describe("selectNode", () => {
    it("selects a node", () => {
      const state = createInitialState("explorer");
      const updated = selectNode(state, "check-auth");
      expect(updated.selectedNodeId).toBe("check-auth");
    });

    it("deselects when same node selected", () => {
      const state = createInitialState("explorer");
      const selected = selectNode(state, "check-auth");
      const deselected = selectNode(selected, null);
      expect(deselected.selectedNodeId).toBeNull();
    });
  });

  describe("scenario: ed25519-only (blocked at dual-class gate 2109)", () => {
    it("runs to end with quorum-gate fail", () => {
      const state = createInitialState("scenario-stepper");
      const started = startScenario(state, "ed25519-only");
      expect(started.activeScenarioId).toBe("ed25519-only");
      expect(started.scenarioSteps.length).toBeGreaterThan(0);

      const finished = runToEnd(started);
      const quorumState = finished.nodeStates.get("quorum-gate");
      expect(quorumState?.status).toBe("fail");
      const rejectState = finished.nodeStates.get("outcome-reject");
      expect(rejectState?.status).toBe("fail");
    });
  });

  describe("scenario: mldsa-only (blocked at dual-class gate 2108)", () => {
    it("runs to end with quorum-gate fail", () => {
      const state = createInitialState("scenario-stepper");
      const started = startScenario(state, "mldsa-only");
      const finished = runToEnd(started);
      const quorumState = finished.nodeStates.get("quorum-gate");
      expect(quorumState?.status).toBe("fail");
      const rejectState = finished.nodeStates.get("outcome-reject");
      expect(rejectState?.status).toBe("fail");
    });
  });

  describe("scenario: hybrid-pass (approved)", () => {
    it("runs to end with outcome-pass", () => {
      const state = createInitialState("scenario-stepper");
      const started = startScenario(state, "hybrid-pass");
      const finished = runToEnd(started);
      const passState = finished.nodeStates.get("outcome-pass");
      expect(passState?.status).toBe("pass");
      const policyState = finished.nodeStates.get("policy-gate");
      expect(policyState?.status).toBe("pass");
    });
  });

  describe("scenario: policy-block (blocked at policy gate)", () => {
    it("runs to end with policy-gate fail", () => {
      const state = createInitialState("scenario-stepper");
      const started = startScenario(state, "policy-block");
      const finished = runToEnd(started);
      const policyState = finished.nodeStates.get("policy-gate");
      expect(policyState?.status).toBe("fail");
      const rejectState = finished.nodeStates.get("outcome-reject");
      expect(rejectState?.status).toBe("fail");
    });
  });

  describe("scenario: timelock-rotation (queued then executed)", () => {
    it("runs to end with outcome-pass", () => {
      const state = createInitialState("scenario-stepper");
      const started = startScenario(state, "timelock-rotation");
      const finished = runToEnd(started);
      const passState = finished.nodeStates.get("outcome-pass");
      expect(passState?.status).toBe("pass");
      const policyState = finished.nodeStates.get("policy-gate");
      expect(policyState?.status).toBe("pending");
    });
  });

  describe("step forward / backward", () => {
    it("steps through scenario and can step back", () => {
      const state = createInitialState("scenario-stepper");
      const started = startScenario(state, "hybrid-pass");

      const step1 = stepForward(started);
      expect(step1.activeStepIndex).toBe(0);
      expect(step1.nodeStates.get("ed25519-signer")?.status).toBe("active");

      const step2 = stepForward(step1);
      expect(step2.activeStepIndex).toBe(1);

      const back1 = stepBackward(step2);
      expect(back1.activeStepIndex).toBe(0);
      expect(back1.nodeStates.get("mldsa-signer")?.status).toBe("idle");
    });
  });

  describe("resetScenario", () => {
    it("resets all nodes to idle", () => {
      const state = createInitialState("scenario-stepper");
      const started = startScenario(state, "hybrid-pass");
      const advanced = runToEnd(started);
      const reset = resetScenario(advanced);
      expect(reset.activeStepIndex).toBe(-1);
      for (const [, ns] of reset.nodeStates) {
        expect(ns.status).toBe("idle");
      }
    });
  });

  describe("mapErrorCodeToGate", () => {
    it("maps 2108 to quorum-gate", () => {
      expect(mapErrorCodeToGate(2108)).toBe("quorum-gate");
    });

    it("maps 2109 to quorum-gate", () => {
      expect(mapErrorCodeToGate(2109)).toBe("quorum-gate");
    });

    it("maps 2205 to policy-gate", () => {
      expect(mapErrorCodeToGate(2205)).toBe("policy-gate");
    });

    it("maps 2207 to policy-gate", () => {
      expect(mapErrorCodeToGate(2207)).toBe("policy-gate");
    });

    it("maps 2303 to policy-gate", () => {
      expect(mapErrorCodeToGate(2303)).toBe("policy-gate");
    });

    it("returns undefined for unknown codes", () => {
      expect(mapErrorCodeToGate(9999)).toBeUndefined();
    });
  });

  describe("mapErrorCodeToName", () => {
    it("maps 2108 to InsufficientEd25519Threshold", () => {
      expect(mapErrorCodeToName(2108)).toBe("InsufficientEd25519Threshold");
    });

    it("maps 2109 to InsufficientMlDsaThreshold", () => {
      expect(mapErrorCodeToName(2109)).toBe("InsufficientMlDsaThreshold");
    });

    it("returns UnknownError for unmapped codes", () => {
      expect(mapErrorCodeToName(9999)).toBe("UnknownError");
    });
  });

  describe("applyLiveTrace", () => {
    it("highlights ed25519-signer when ed25519 sigs collected", () => {
      const state = createInitialState("live-trace");
      const updated = applyLiveTrace(state, {
        collectedEd25519: 1,
        collectedMlDsa: 0,
        requiredEd25519: 1,
        requiredMlDsa: 1,
      });
      expect(updated.nodeStates.get("ed25519-signer")?.status).toBe("pass");
      expect(updated.nodeStates.get("mldsa-signer")?.status).toBe("idle");
    });

    it("shows fail gate on error code", () => {
      const state = createInitialState("live-trace");
      const updated = applyLiveTrace(state, {
        collectedEd25519: 1,
        collectedMlDsa: 0,
        requiredEd25519: 1,
        requiredMlDsa: 1,
        errorCode: 2109,
      });
      expect(updated.nodeStates.get("quorum-gate")?.status).toBe("fail");
      expect(updated.nodeStates.get("outcome-reject")?.status).toBe("fail");
    });

    it("shows all pass on successful simulation", () => {
      const state = createInitialState("live-trace");
      const updated = applyLiveTrace(state, {
        collectedEd25519: 1,
        collectedMlDsa: 1,
        requiredEd25519: 1,
        requiredMlDsa: 1,
        simulationSuccess: true,
      });
      expect(updated.nodeStates.get("outcome-pass")?.status).toBe("pass");
      expect(updated.nodeStates.get("quorum-gate")?.status).toBe("pass");
    });
  });

  describe("all 5 presets exist", () => {
    const expectedIds = ["ed25519-only", "mldsa-only", "hybrid-pass", "policy-block", "timelock-rotation"];
    for (const id of expectedIds) {
      it(`preset "${id}" exists`, () => {
        expect(SCENARIO_PRESETS.find((p) => p.id === id)).toBeDefined();
      });
    }
  });
});
