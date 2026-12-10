import { describe, expect, it } from "vitest";
import { DomainError } from "@/src/core/errors";
import { ServiceTaskStatusSchema } from "@/src/contracts/api/dispatch";
import { serviceTaskTransition, type ServiceTaskAction } from "./service-tasks";
import { describeEvent } from "./events";

describe("service task transitions", () => {
  const allowed: Record<string, string> = {
    "open:take": "in_progress", "in_progress:complete": "done",
    "open:cancel": "cancelled", "in_progress:cancel": "cancelled",
  };
  for (const status of ServiceTaskStatusSchema.options) {
    for (const action of ["take", "complete", "cancel"] satisfies ServiceTaskAction[]) {
      it(`${status} → ${action}`, () => {
        const next = allowed[`${status}:${action}`];
        if (next) expect(serviceTaskTransition(status, action)).toBe(next);
        else {
          expect(() => serviceTaskTransition(status, action)).toThrow(DomainError);
          expect(() => serviceTaskTransition(status, action)).toThrow(expect.objectContaining({ code: "service_task_wrong_status", status: 409 }));
        }
      });
    }
  }
  it("uses fixed Polish descriptions without echoing notes or cancellation reasons", () => {
    const expected = {
      "service_task.created": "Utworzono zadanie serwisowe",
      "service_task.taken": "Operator przyjął zadanie serwisowe",
      "service_task.completed": "Zakończono zadanie serwisowe",
      "service_task.cancelled": "Anulowano zadanie serwisowe",
    };
    for (const [type, text] of Object.entries(expected)) {
      expect(describeEvent({ type, payload: { note: "secret PIN 123456", reason: "private@example.com" } }).text).toBe(text);
    }
  });
});
