// Wachtrij voor taken in de browser (formuliercontroles en tests): er draait er per wachtrij maar één tegelijk,
// zodat de computer en de sites niet zwaar belast worden.

export class JobQueue {
  private readonly queue: number[] = [];
  private running: Promise<void> | null = null;
  private readonly run: (id: number) => Promise<void>;
  private readonly name: string;

  constructor(name: string, run: (id: number) => Promise<void>) {
    this.name = name;
    this.run = run;
  }

  /** Zet een taak in de wachtrij (dubbele aanvragen worden genegeerd). */
  request(id: number): void {
    if (!this.queue.includes(id)) this.queue.push(id);
    this.running ??= this.drain();
  }

  /** Wacht tot de wachtrij leeg is (handig voor tests en bij afsluiten). */
  async idle(): Promise<void> {
    while (this.running) await this.running;
  }

  private async drain(): Promise<void> {
    try {
      while (this.queue.length > 0) {
        const id = this.queue.shift()!;
        try {
          await this.run(id);
        } catch (error) {
          console.error(`${this.name} ${id} liep vast:`, error);
        }
      }
    } finally {
      this.running = null;
    }
  }
}
