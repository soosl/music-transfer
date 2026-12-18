import { type Command } from "../../shared/api.js";

// Validate untrusted browser input before a job can read state or contact a service.
export function parseCommand(input: unknown): Command | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const body = input as Record<string, unknown>;
  const { action, revision } = body;
  if (typeof action !== "string") return null;
  switch (action) {
    case "yandex":
    case "google":
    case "export":
    case "cancel":
      return { action };
  }
  if (typeof revision !== "string" || !/^[a-f0-9]{64}$/.test(revision))
    return null;
  switch (action) {
    case "select": {
      const { likes, keys, limit, backup } = body;
      if (
        typeof likes !== "boolean" ||
        typeof backup !== "boolean" ||
        !Array.isArray(keys) ||
        !keys.every((k) => typeof k === "string") ||
        (limit !== 0 && limit !== 15)
      )
        return null;
      return { action, revision, likes, keys, backup, limit };
    }
    case "choose": {
      const { track, id, manual, skip } = body;
      if (typeof track !== "string" || !track) return null;
      if (skip === true) return { action, revision, track, skip };
      if (typeof id !== "string" || !/^[-\w]{11}$/.test(id)) return null;
      return { action, revision, track, id, manual: manual === true };
    }
    case "apply":
      return {
        action,
        revision,
        confirm: body.confirm === true,
        auto: body.auto === true,
      };
    case "verify":
    case "expand":
    case "match":
    case "retry":
      return { action, revision };
    default:
      return null;
  }
}
