import { type FeedbackNote, type FeedbackRecipient, type FeedbackSubject, newFeedbackId, readFeedbackNote } from "./feedback";

export interface FeedbackEditorHost {
  recipient(): FeedbackRecipient | null;
  attach(note: FeedbackNote): Promise<unknown>;
  draftChanged?(dirty: boolean): void;
}
const drafts = new Map<string, { comment: string; recipient: FeedbackRecipient | null }>();

export function createFeedbackEditor(subject: FeedbackSubject, host: FeedbackEditorHost, close: () => void, capturedRecipient = host.recipient()): HTMLElement {
  const key = `${subject.kind}:${subject.source}:${subject.revision}:${JSON.stringify(subject.rect)}`;
  const saved = drafts.get(key);
  const recipient = saved?.recipient ?? capturedRecipient;
  const id = newFeedbackId();
  let revision = 1;
  let lastAdded = "";
  let pending = false;
  const root = document.createElement("section");
  root.className = "visual-feedback-editor ui-fields";
  root.setAttribute("aria-label", "Visual feedback");
  const heading = document.createElement("strong");
  heading.className = "ui-notice__title";
  heading.textContent = subject.title || "Selected area";
  const source = document.createElement("div");
  source.className = "visual-feedback-source ui-caption ui-caption--inline";
  source.textContent = subject.source;
  const preview = document.createElement("div");
  preview.className = "visual-feedback-evidence ui-prose";
  if (subject.image) {
    const image = document.createElement("img");
    image.src = subject.image;
    image.alt = `Captured ${subject.title || "page"}`;
    preview.append(image);
  } else {
    const quote = document.createElement("pre");
    quote.textContent = (subject.text || subject.html || "Element context captured").slice(0,1200);
    preview.append(quote);
  }
  const label = document.createElement("label");
  label.textContent = "What should change?";
  const input = document.createElement("textarea");
  input.className = "ui-field ui-field--multiline";
  input.value = saved?.comment ?? "";
  input.rows = 3;
  input.setAttribute("aria-label", "Feedback comment");
  label.append(input);
  const destination = document.createElement("div");
  destination.className = "visual-feedback-destination ui-caption ui-caption--inline";
  destination.textContent = recipient ? `Add to prompt for ${recipient.label}` : "Select a prompt recipient, then select this subject again.";
  const status = document.createElement("div");
  status.className = "visual-feedback-status ui-state-word";
  status.setAttribute("role", "status");
  const actions = document.createElement("div");
  actions.className = "visual-feedback-actions ui-dialog__actions";
  const cancel = document.createElement("button");
  cancel.className = "ui-button ui-button--small";
  cancel.type = "button"; cancel.textContent = "Close";
  const add = document.createElement("button");
  add.className = "ui-button ui-button--small ui-button--primary";
  add.type = "button"; add.textContent = "Add to prompt";
  const retain = (): void => {
    drafts.set(key, { comment: input.value, recipient });
    if (drafts.size > 64) {
      const oldest = drafts.keys().next().value;
      if (oldest !== undefined && oldest !== key) drafts.delete(oldest);
    }
    add.disabled = pending || recipient === null || input.value.trim() === "";
    host.draftChanged?.(input.value.trim() !== "" && input.value !== lastAdded);
  };
  input.addEventListener("input", retain);
  cancel.addEventListener("click", () => { retain(); close(); });
  root.addEventListener("keydown", event => {
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); retain(); close(); }
  });
  add.addEventListener("click", async () => {
    if (!recipient || add.disabled) return;
    if (host.recipient()?.key !== recipient.key) {
      status.dataset.tone = "warning";
      status.textContent = "The prompt recipient changed. Restore the original recipient to keep this note attached to the same task.";
      return;
    }
    if (lastAdded === input.value) { status.dataset.tone = "quiet"; status.textContent = "Already added to the prompt. Nothing was sent."; return; }
    const candidate: FeedbackNote = { schema: "monolex.visual-feedback.v1", id, revision,
      subject, comment: input.value, recipient };
    const note = readFeedbackNote(candidate);
    if (!note) { status.dataset.tone = "warning"; status.textContent = "This selection is too large or invalid. Select a smaller area."; return; }
    pending = true; add.disabled = true; status.dataset.tone = "neutral"; status.textContent = "Adding to prompt…";
    try {
      await host.attach(note);
      lastAdded = note.comment; revision += 1;
      status.dataset.tone = "success";
      status.textContent = input.value === note.comment ? "Added to the prompt. Review it there before sending."
        : "The earlier version was added. Your latest edits are still a draft.";
    } catch (error) {
      status.dataset.tone = "danger";
      status.textContent = error instanceof Error ? error.message : String(error);
    } finally { pending = false; retain(); }
  });
  actions.append(cancel, add);
  root.append(heading, source, preview, label, destination, status, actions);
  retain();
  return root;
}
