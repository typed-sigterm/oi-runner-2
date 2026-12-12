import { createContext } from '@moeru/eventa/adapters/event-target';

export function createWebviewContext(
  send: (message: unknown) => void,
  subscribe: (listener: (message: unknown) => void) => { dispose: () => void },
) {
  // Dispatches from the adapter go to VS Code. Incoming frames go to its listener.
  const target = new class extends EventTarget {
    override dispatchEvent(event: Event) {
      if (event instanceof CustomEvent)
        send({ oiRunnerEventa: event.detail });
      return true;
    }

    receive(frame: unknown) {
      super.dispatchEvent(new CustomEvent('message', { detail: frame }));
    }
  }();
  const adapter = createContext(target, { errorEventName: false });
  const listener = subscribe((message) => {
    if (!message || typeof message !== 'object' || !('oiRunnerEventa' in message))
      return;
    target.receive(message.oiRunnerEventa);
  });

  return {
    context: adapter.context,
    dispose() {
      listener.dispose();
      adapter.dispose();
    },
  };
}

export type WebviewEventContext = ReturnType<typeof createWebviewContext>['context'];
