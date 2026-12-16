export type AssistanceRequestStatus =
  | "CREATED"
  | "MATCHING"
  | "ASSIGNED"
  | "EN_ROUTE"
  | "ON_SITE"
  | "COMPLETED"
  | "CANCELLED";

export type AssistanceRequestEvent =
  | "MATCHING_STARTED"
  | "PROVIDER_ACCEPTED"
  | "PROVIDER_EN_ROUTE"
  | "PROVIDER_ON_SITE"
  | "COMPLETION_CONFIRMED"
  | "PROVIDER_SELF_COMPLETED"
  | "CANCELLED_BY_CUSTOMER"
  | "CANCELLED_BY_PROVIDER"
  | "CANCELLED_BY_SYSTEM";

export interface TransitionResult {
  newStatus: AssistanceRequestStatus;
  applyProviderPenalty: boolean;
  refundProviderCredits: boolean;
  captureProviderCredits: boolean;
}

type TransitionMap = Partial<
  Record<AssistanceRequestEvent, TransitionResult>
>;

const TRANSITIONS: Record<AssistanceRequestStatus, TransitionMap> = {
  CREATED: {
    MATCHING_STARTED: {
      newStatus: "MATCHING",
      applyProviderPenalty: false,
      refundProviderCredits: false,
      captureProviderCredits: false,
    },
    CANCELLED_BY_CUSTOMER: {
      newStatus: "CANCELLED",
      applyProviderPenalty: false,
      refundProviderCredits: false,
      captureProviderCredits: false,
    },
    CANCELLED_BY_SYSTEM: {
      newStatus: "CANCELLED",
      applyProviderPenalty: false,
      refundProviderCredits: false,
      captureProviderCredits: false,
    },
  },
  MATCHING: {
    PROVIDER_ACCEPTED: {
      newStatus: "ASSIGNED",
      applyProviderPenalty: false,
      refundProviderCredits: false,
      captureProviderCredits: false,
    },
    CANCELLED_BY_CUSTOMER: {
      newStatus: "CANCELLED",
      applyProviderPenalty: false,
      refundProviderCredits: false,
      captureProviderCredits: false,
    },
    CANCELLED_BY_PROVIDER: {
      newStatus: "CANCELLED",
      applyProviderPenalty: false,
      refundProviderCredits: false,
      captureProviderCredits: false,
    },
    CANCELLED_BY_SYSTEM: {
      newStatus: "CANCELLED",
      applyProviderPenalty: false,
      refundProviderCredits: false,
      captureProviderCredits: false,
    },
  },
  ASSIGNED: {
    PROVIDER_SELF_COMPLETED: {
      newStatus: "COMPLETED",
      applyProviderPenalty: false,
      refundProviderCredits: false,
      captureProviderCredits: true,
    },
    COMPLETION_CONFIRMED: {
      newStatus: "COMPLETED",
      applyProviderPenalty: false,
      refundProviderCredits: false,
      captureProviderCredits: true,
    },
    PROVIDER_EN_ROUTE: {
      newStatus: "EN_ROUTE",
      applyProviderPenalty: false,
      refundProviderCredits: false,
      captureProviderCredits: false,
    },
    CANCELLED_BY_CUSTOMER: {
      newStatus: "CANCELLED",
      applyProviderPenalty: false,
      refundProviderCredits: false,
      captureProviderCredits: true,
    },
    CANCELLED_BY_PROVIDER: {
      newStatus: "CANCELLED",
      applyProviderPenalty: true,
      refundProviderCredits: false,
      captureProviderCredits: true,
    },
    CANCELLED_BY_SYSTEM: {
      newStatus: "CANCELLED",
      applyProviderPenalty: false,
      refundProviderCredits: true,
      captureProviderCredits: false,
    },
  },
  EN_ROUTE: {
    PROVIDER_SELF_COMPLETED: {
      newStatus: "COMPLETED",
      applyProviderPenalty: false,
      refundProviderCredits: false,
      captureProviderCredits: true,
    },
    COMPLETION_CONFIRMED: {
      newStatus: "COMPLETED",
      applyProviderPenalty: false,
      refundProviderCredits: false,
      captureProviderCredits: true,
    },
    PROVIDER_ON_SITE: {
      newStatus: "ON_SITE",
      applyProviderPenalty: false,
      refundProviderCredits: false,
      captureProviderCredits: false,
    },
    CANCELLED_BY_CUSTOMER: {
      newStatus: "CANCELLED",
      applyProviderPenalty: false,
      refundProviderCredits: false,
      captureProviderCredits: true,
    },
    CANCELLED_BY_PROVIDER: {
      newStatus: "CANCELLED",
      applyProviderPenalty: true,
      refundProviderCredits: false,
      captureProviderCredits: true,
    },
    CANCELLED_BY_SYSTEM: {
      newStatus: "CANCELLED",
      applyProviderPenalty: true,
      refundProviderCredits: false,
      captureProviderCredits: true,
    },
  },
  ON_SITE: {
    PROVIDER_SELF_COMPLETED: {
      newStatus: "COMPLETED",
      applyProviderPenalty: false,
      refundProviderCredits: false,
      captureProviderCredits: true,
    },
    COMPLETION_CONFIRMED: {
      newStatus: "COMPLETED",
      applyProviderPenalty: false,
      refundProviderCredits: false,
      captureProviderCredits: true,
    },
    CANCELLED_BY_SYSTEM: {
      newStatus: "CANCELLED",
      applyProviderPenalty: false,
      refundProviderCredits: true,
      captureProviderCredits: false,
    },
  },
  COMPLETED: {},
  CANCELLED: {},
};

export class InvalidTransitionError extends Error {
  constructor(
    from: AssistanceRequestStatus,
    event: AssistanceRequestEvent
  ) {
    super(`Invalid transition: ${from} -> ${event}`);
    this.name = "InvalidTransitionError";
  }
}

export function transition(
  currentStatus: AssistanceRequestStatus,
  event: AssistanceRequestEvent
): TransitionResult {
  const result = TRANSITIONS[currentStatus]?.[event];
  if (!result) {
    throw new InvalidTransitionError(currentStatus, event);
  }
  return result;
}

export function canTransition(
  currentStatus: AssistanceRequestStatus,
  event: AssistanceRequestEvent
): boolean {
  return Boolean(TRANSITIONS[currentStatus]?.[event]);
}

export function isTerminal(status: AssistanceRequestStatus): boolean {
  return status === "COMPLETED" || status === "CANCELLED";
}
