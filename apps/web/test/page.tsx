import assert from 'node:assert/strict';
import { act, type ReactNode } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import common from '../messages/en/common.json';
import labby from '../messages/en/labby.json';

// A page in a made-up browser for the screens of the agent sessions. `answer` stands in for the
// api, and `went` keeps where the page was sent.
export interface TestPage {
  render(children: ReactNode): Promise<void>;
  went: string[];
  // Reads all that is shown from the api again.
  refresh(): Promise<void>;
  close(): Promise<void>;
}

export const settle = async () => {
  for (let i = 0; i < 8; i++) await act(() => new Promise((resolve) => setTimeout(resolve, 5)));
};

export const pageText = () => document.body.textContent ?? '';

// A link that looks like a button is one too. `within` narrows it to one part of the page.
export const findButton = (name: string, within = 'body') =>
  [
    ...document.querySelectorAll<HTMLButtonElement>(
      `:is(${within}) :is(button, a[data-slot='button'])`,
    ),
  ].find((el) => (el.getAttribute('aria-label') ?? el.textContent) === name);

export async function press(name: string, within?: string) {
  const found = findButton(name, within);
  assert.ok(found, `no button "${name}"`);
  await act(async () => found.click());
  await settle();
}

// A menu opens on the key as on the pointer.
export async function openMenu(name: string) {
  const found = findButton(name);
  assert.ok(found, `no menu "${name}"`);
  const down = new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true });
  await act(async () => void found.dispatchEvent(down));
  await settle();
}

export async function pressItem(name: string) {
  const found = [...document.querySelectorAll<HTMLElement>('[role=menuitem]')].find(
    (el) => el.textContent === name,
  );
  assert.ok(found, `no item "${name}"`);
  await act(async () => found.click());
  await settle();
}

export async function write(field: HTMLInputElement | HTMLTextAreaElement, text: string) {
  const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!;
  await act(async () => {
    set.set!.call(field, text);
    field.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
}

export async function openPage(
  url: string,
  answer: (url: URL, init?: RequestInit) => Response | Promise<Response>,
): Promise<TestPage> {
  const dom = new JSDOM('<div id="root"></div>', { url, pretendToBeVisual: true });
  dom.window.__ITSAPLAN_ENV__ = { apiUrl: 'http://api.test', privacyUrl: '', termsUrl: '' };
  const noObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Object.assign(dom.window, {
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    ResizeObserver: noObserver,
    IntersectionObserver: noObserver,
  });
  dom.window.HTMLElement.prototype.scrollTo = () => {};
  const globals = {
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    localStorage: dom.window.localStorage,
    HTMLElement: dom.window.HTMLElement,
    HTMLInputElement: dom.window.HTMLInputElement,
    Element: dom.window.Element,
    Node: dom.window.Node,
    NodeFilter: dom.window.NodeFilter,
    CustomEvent: dom.window.CustomEvent,
    Event: dom.window.Event,
    MutationObserver: dom.window.MutationObserver,
    ResizeObserver: noObserver,
    IntersectionObserver: noObserver,
    getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const originals = new Map(
    Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, value });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = ((input, init) => answer(new URL(String(input)), init)) as typeof fetch;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { createRoot } = await import('react-dom/client');
  const { SyncProvider } = await import('@/context/syncContext');
  const { RelativeTimeProvider } = await import('@/context/relativeTimeContext');
  const root: Root = createRoot(document.getElementById('root')!);
  const went: string[] = [];
  const go = (path: string) => void went.push(path);

  return {
    went,
    async render(children) {
      await act(async () =>
        root.render(
          <AppRouterContext.Provider value={{ push: go, replace: go } as never}>
            <QueryClientProvider client={client}>
              <NextIntlClientProvider locale="en" messages={{ common, labby }} timeZone="UTC">
                <RelativeTimeProvider>
                  <SyncProvider>{children}</SyncProvider>
                </RelativeTimeProvider>
              </NextIntlClientProvider>
            </QueryClientProvider>
          </AppRouterContext.Provider>,
        ),
      );
      await settle();
    },
    async refresh() {
      await act(() => client.invalidateQueries());
      await settle();
    },
    async close() {
      await act(async () => root.unmount());
      client.clear();
      // What the queries still tell is told before the page is gone.
      await settle();
      globalThis.fetch = originalFetch;
      dom.window.close();
      for (const [name, descriptor] of originals) {
        if (descriptor) Object.defineProperty(globalThis, name, descriptor);
        else Reflect.deleteProperty(globalThis, name);
      }
    },
  };
}
