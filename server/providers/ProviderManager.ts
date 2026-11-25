class ProviderManager {
  private activeProvider = {
    id: "echo-song-engine",
    name: "Echo Music Hybrid Song Engine (InnerTube + 320kbps Saavn + Lossless FLAC)",
    isConfigured: () => true,
  };

  getProvider() {
    return this.activeProvider;
  }

  getProviderStatus() {
    return {
      activeProviderId: this.activeProvider.id,
      activeProviderName: this.activeProvider.name,
      isConfigured: true,
      availableProviders: [
        {
          id: this.activeProvider.id,
          name: this.activeProvider.name,
          isConfigured: true,
        },
      ],
    };
  }
}

export const providerManager = new ProviderManager();
