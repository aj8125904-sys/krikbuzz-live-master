export interface ExternalProviderMatch {
  externalId: string;
  title: string;
  status: 'live' | 'upcoming' | 'completed';
  fetchedAt: string;
  sourceAttribution: string;
}

export interface CricketDataProvider {
  readonly name: string;
  readonly isConfigured: boolean;
  fetchMatches(): Promise<ExternalProviderMatch[]>;
}

class UnconfiguredSimulatorFallbackProvider implements CricketDataProvider {
  readonly name = 'SIMULATOR';
  readonly isConfigured = false;

  async fetchMatches(): Promise<ExternalProviderMatch[]> {
    return [];
  }
}

export function createCricketDataProvider(): CricketDataProvider {
  const providerName = process.env['CRICKET_DATA_PROVIDER']?.trim() || '';
  const apiKey = process.env['CRICKET_DATA_API_KEY']?.trim() || '';

  if (!providerName || !apiKey) {
    return new UnconfiguredSimulatorFallbackProvider();
  }

  // Adapter hook ready for licensed external providers when credentials are supplied.
  return {
    name: providerName,
    isConfigured: true,
    async fetchMatches() {
      return [];
    },
  };
}
