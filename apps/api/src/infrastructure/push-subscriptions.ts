export type PushSubscriptionRecord = {
  endpoint: string;
  keys?: {
    p256dh?: string;
    auth?: string;
  };
  updatedAt: string;
};

const subscriptionsByProvider = new Map<string, PushSubscriptionRecord>();

export function saveProviderPushSubscription(
  providerId: string,
  subscription: { endpoint: string; keys?: { p256dh?: string; auth?: string } }
): PushSubscriptionRecord {
  const record: PushSubscriptionRecord = {
    endpoint: subscription.endpoint,
    keys: subscription.keys,
    updatedAt: new Date().toISOString(),
  };
  subscriptionsByProvider.set(providerId, record);
  return record;
}

export function getProviderPushSubscription(providerId: string): PushSubscriptionRecord | null {
  return subscriptionsByProvider.get(providerId) ?? null;
}

export function removeProviderPushSubscription(providerId: string): void {
  subscriptionsByProvider.delete(providerId);
}
