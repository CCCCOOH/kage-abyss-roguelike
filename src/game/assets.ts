export class AssetStore {
  private images = new Map<string, HTMLImageElement>();

  public async loadAll(paths: string[]): Promise<void> {
    const unique = Array.from(new Set(paths));
    await Promise.all(
      unique.map(
        (p) =>
          new Promise<void>((resolve) => {
            if (this.images.has(p)) {
              resolve();
              return;
            }
            const img = new Image();
            img.onload = () => {
              this.images.set(p, img);
              resolve();
            };
            img.onerror = () => {
              console.warn('Failed to load asset:', p);
              resolve();
            };
            img.src = p;
          })
      )
    );
  }

  public get(path: string): HTMLImageElement | null {
    return this.images.get(path) ?? null;
  }
}
