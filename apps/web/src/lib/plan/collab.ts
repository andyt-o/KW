// Opens the shared plan document: Yjs over the Hocuspocus provider, offline IndexedDB copy, a ProseMirror editor bound to it, and proposal drafts that send only the local diff. Used by the map plan page.
import { HocuspocusProvider } from '@hocuspocus/provider';
import { baseKeymap } from 'prosemirror-commands';
import { keymap } from 'prosemirror-keymap';
import { EditorState } from 'prosemirror-state';
import { schema } from 'prosemirror-schema-basic';
import { EditorView } from 'prosemirror-view';
import { redo, undo, yCursorPlugin, yUndoPlugin, ySyncPlugin } from 'y-prosemirror';
import { IndexeddbPersistence } from 'y-indexeddb';
import * as Y from 'yjs';
import { readToken } from '../theme/tokens';

export const PLAN_FRAGMENT = 'plan';
const MEMBER_COLOR_COUNT = 6;

export interface PlanDocumentOptions {
  url: string;
  token: string;
  documentName: string;
  container: HTMLElement;
  editable: boolean;
  displayName: string;
  onStatus: (status: string) => void;
}

export interface PlanDraft {
  exportProposal(): string;
  destroy(): void;
}

export interface PlanDocument {
  undo(): void;
  redo(): void;
  startProposal(container: HTMLElement): PlanDraft;
  destroy(): void;
}

function memberColor(clientId: number): string {
  const index = (clientId % MEMBER_COLOR_COUNT) + 1;
  return readToken(`--member-${index}`);
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

export function openPlanDocument(options: PlanDocumentOptions): PlanDocument {
  const ydoc = new Y.Doc();
  const offline = new IndexeddbPersistence(options.documentName, ydoc);
  const provider = new HocuspocusProvider({
    url: options.url,
    name: options.documentName,
    document: ydoc,
    token: options.token,
    onStatus: ({ status }) => options.onStatus(status),
  });
  const fragment = ydoc.getXmlFragment(PLAN_FRAGMENT);
  const cursorPlugins = provider.awareness ? [yCursorPlugin(provider.awareness)] : [];
  provider.setAwarenessField('user', { name: options.displayName, color: memberColor(ydoc.clientID) });

  const view = new EditorView(options.container, {
    state: EditorState.create({
      schema,
      plugins: [
        ySyncPlugin(fragment),
        ...cursorPlugins,
        yUndoPlugin(),
        keymap({ 'Mod-z': undo, 'Mod-y': redo, 'Shift-Mod-z': redo }),
        keymap(baseKeymap),
      ],
    }),
    editable: () => options.editable,
  });

  let draft: { doc: Y.Doc; view: EditorView } | null = null;

  return {
    undo() {
      undo(view.state);
    },
    redo() {
      redo(view.state);
    },
    startProposal(container: HTMLElement): PlanDraft {
      draft?.view.destroy();
      draft?.doc.destroy();
      const draftDoc = new Y.Doc();
      Y.applyUpdate(draftDoc, Y.encodeStateAsUpdate(ydoc));
      const draftView = new EditorView(container, {
        state: EditorState.create({
          schema,
          plugins: [ySyncPlugin(draftDoc.getXmlFragment(PLAN_FRAGMENT)), keymap(baseKeymap)],
        }),
        editable: () => true,
      });
      draft = { doc: draftDoc, view: draftView };
      const baseVector = Y.encodeStateVector(ydoc);
      return {
        exportProposal(): string {
          return toBase64(Y.encodeStateAsUpdate(draftDoc, baseVector));
        },
        destroy() {
          draftView.destroy();
          draftDoc.destroy();
          if (draft?.doc === draftDoc) {
            draft = null;
          }
        },
      };
    },
    destroy() {
      draft?.view.destroy();
      draft?.doc.destroy();
      draft = null;
      view.destroy();
      provider.destroy();
      void offline.destroy();
      ydoc.destroy();
    },
  };
}
