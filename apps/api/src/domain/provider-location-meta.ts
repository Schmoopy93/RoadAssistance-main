type ProviderLocationMeta = {
  updatedAt: Date;
  heading?: number;
};

const metaByProviderId = new Map<string, ProviderLocationMeta>();

export function setProviderLocationMeta(
  providerId: string,
  data: { heading?: number; updatedAt?: Date } = {}
): ProviderLocationMeta {
  const next: ProviderLocationMeta = {
    updatedAt: data.updatedAt ?? new Date(),
    heading: data.heading,
  };
  metaByProviderId.set(providerId, next);
  return next;
}

export function getProviderLocationMeta(providerId: string): ProviderLocationMeta | null {
  return metaByProviderId.get(providerId) ?? null;
}
