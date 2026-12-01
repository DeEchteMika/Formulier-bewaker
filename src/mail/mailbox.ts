// De testmailbox: zoeken of er een mail met een bepaalde testcode is binnengekomen.

import { ImapFlow } from "imapflow";

/** Iets waarin de tool naar testcodes kan zoeken (de echte IMAP-mailbox, of een nep-versie in tests). */
export interface Mailbox {
  /**
   * Zoekt per testcode een mail (in onderwerp of tekst) die na `since` is binnengekomen.
   * Geeft per gevonden code het moment van binnenkomst.
   */
  findCodes(codes: string[], since: Date): Promise<Map<string, Date>>;
  /** Een omschrijving voor in de terminal, bijv. "formtest@pdk.nl op mail.pdk.nl". */
  label: string;
}

export interface ImapSettings {
  host: string;
  port: number;
  user: string;
  password: string;
  folder?: string;
}

export function createImapMailbox(settings: ImapSettings): Mailbox {
  const folder = settings.folder ?? "INBOX";

  return {
    label: `${settings.user} op ${settings.host}`,
    async findCodes(codes, since) {
      const found = new Map<string, Date>();
      if (codes.length === 0) return found;

      const client = new ImapFlow({
        host: settings.host,
        port: settings.port,
        secure: settings.port === 993, // 993 = versleuteld vanaf de start; anders STARTTLS
        auth: { user: settings.user, pass: settings.password },
        logger: false,
        connectionTimeout: 20_000,
      });
      await client.connect();
      const lock = await client.getMailboxLock(folder);
      try {
        for (const code of codes) {
          // IMAP SINCE kijkt alleen naar de datum; de precieze tijd controleren we hieronder.
          const uids = await client.search({ since, or: [{ subject: code }, { body: code }] }, { uid: true });
          if (!uids || uids.length === 0) continue;
          let earliest: Date | null = null;
          for await (const message of client.fetch(uids, { internalDate: true }, { uid: true })) {
            const date = message.internalDate ? new Date(message.internalDate) : null;
            if (date && date >= since && (!earliest || date < earliest)) earliest = date;
          }
          if (earliest) found.set(code, earliest);
        }
      } finally {
        lock.release();
        await client.logout().catch(() => {});
      }
      return found;
    },
  };
}
