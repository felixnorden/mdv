import { type ServerMessage } from "@mdv/core/protocol";

export type Client = {
  readonly send: (message: ServerMessage) => void;
  readonly close: () => void;
  /** The last snapshot served on this connection; `undefined` before the first. */
  lastSnapshotSeq?: number;
};

export type ClientHub = {
  readonly size: number;
  readonly add: (client: Client) => void;
  readonly remove: (client: Client) => void;
  readonly broadcast: (message: ServerMessage) => void;
  readonly sendTo: (client: Client, message: ServerMessage) => void;
  readonly closeAll: () => void;
};

/**
 * One place that owns connected sockets, fan-out, and removal of failed
 * clients. A send that throws removes that client and leaves the rest.
 */
export const createClientHub = (): ClientHub => {
  const clients = new Set<Client>();

  const remove = (client: Client): void => {
    clients.delete(client);
  };

  const sendTo = (client: Client, message: ServerMessage): void => {
    try {
      client.send(message);
    } catch {
      remove(client);
    }
  };

  return {
    get size() {
      return clients.size;
    },
    add: (client) => {
      clients.add(client);
    },
    remove,
    broadcast: (message) => {
      for (const client of clients) sendTo(client, message);
    },
    sendTo,
    closeAll: () => {
      for (const client of clients) {
        try {
          client.close();
        } catch {
          // Closing a dead socket is a no-op.
        }
      }
      clients.clear();
    },
  };
};
