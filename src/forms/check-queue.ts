// Wachtrij voor formuliercontroles: er draait er altijd maar één tegelijk,
// zodat de computer en de sites niet zwaar belast worden.

export class CheckQueue {
  private readonly queue: number[] = [];
  private running: Promise<void> | null = null;
  private readonly run: (siteId: number) => Promise<void>;

  constructor(run: (siteId: number) => Promise<void>) {
    this.run = run;
  }

  /** Zet een site in de wachtrij (dubbele aanvragen worden genegeerd). */
  request(siteId: number): void {
    if (!this.queue.includes(siteId)) this.queue.push(siteId);
    this.running ??= this.drain();
  }

  /** Wacht tot de wachtrij leeg is (handig voor tests en bij afsluiten). */
  async idle(): Promise<void> {
    while (this.running) await this.running;
  }

  private async drain(): Promise<void> {
    try {
      while (this.queue.length > 0) {
        const siteId = this.queue.shift()!;
        try {
          await this.run(siteId);
        } catch (error) {
          console.error(`Formuliercontrole voor site ${siteId} liep vast:`, error);
        }
      }
    } finally {
      this.running = null;
    }
  }
}
