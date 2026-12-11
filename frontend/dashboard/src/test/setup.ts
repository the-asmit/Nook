import "@testing-library/jest-dom/vitest";

import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

afterEach(() => {
  cleanup();
});

// jsdom may lack the modal methods of <dialog>; this stand-in toggles
// `open` the way browsers do (focus trapping is the browser's own).
const proto = HTMLDialogElement.prototype as Partial<HTMLDialogElement>;
if (typeof proto.showModal !== "function") {
  proto.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
}
if (typeof proto.close !== "function") {
  proto.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
}

// jsdom does no layout, so it has no scrollIntoView; scrolling is a no-op.
const element = Element.prototype as Partial<Element>;
if (typeof element.scrollIntoView !== "function") {
  element.scrollIntoView = () => undefined;
}

// jsdom hides [popover] elements but cannot open them (showPopover leaves
// them hidden), so this stand-in marks them open, a stylesheet shows the
// open ones, and no toggle events fire.
const layer = HTMLElement.prototype as Partial<HTMLElement>;
layer.showPopover = function (this: HTMLElement) {
  this.setAttribute("data-open", "");
};
layer.hidePopover = function (this: HTMLElement) {
  this.removeAttribute("data-open");
};
const shown = document.createElement("style");
shown.textContent = "[popover][data-open] { display: block !important; }";
document.head.append(shown);
